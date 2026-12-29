-- Optional local integration for the official PoB2 process. Account credentials
-- stay inside PoB2. Art metadata is sent only to clients requesting it.
local json = require("dkjson")
local M = {}

-- PoB serializes Unique ID with each item but drops its icon. Preserve only
-- the CDN reference and dimensions, before the importer processes the data.
local function itemArt(character)
	local art = {}
	local function dimension(n)
		return type(n) == "number" and n >= 1 and n <= 4 and n % 1 == 0
	end
	local function validId(id)
		return type(id) == "string" and #id == 64 and id:match("^%x+$")
	end
	local function collect(items, parent)
		if type(items) ~= "table" then return end
		for i, item in ipairs(items) do
			if #art >= 96 or i > 96 then return end
			if type(item) == "table" then
				local id, icon = item.id, item.icon
				if validId(id) and
					type(icon) == "string" and #icon <= 1024 and
					(icon:match("^https://web%.poecdn%.com/gen/image/") or icon:match("^https://web%.poecdn%.com/image/")) and
					not icon:find('[%s%c"\\#]') and dimension(item.w) and dimension(item.h) then
					local entry = {id=id, icon=icon, w=item.w, h=item.h}
					-- PoB keeps runes as base names only. The API's socket field
					-- is zero based; array order is not a reliable substitute.
					local socket = item.socket
					if parent and validId(parent.id) and parent.id ~= id and
						type(socket) == "number" and socket % 1 == 0 and socket >= 0 and socket < 32 then
						entry.parentId, entry.socket = parent.id, socket
						local base = item.baseType
						if type(base) == "string" and #base <= 96 and base:match("^[A-Za-z][A-Za-z0-9 '%-]+$") then
							entry.socketBase = base
						end
					end
					art[#art+1] = entry
				end
				if not parent then collect(item.socketedItems, item) end
			end
		end
	end
	collect(character.equipment)
	collect(character.jewels)
	if #art > 0 then return art end
end

function M.exportCharacter(main, character)
	if type(character) ~= "table" or type(character.name) ~= "string" or
		type(character.league) ~= "string" or type(character.level) ~= "number" or
		type(character.equipment) ~= "table" or type(character.passives) ~= "table" or
		type(character.jewels) ~= "table" then
		error("unexpected character snapshot")
	end
	-- A fresh module owns its controls, specs and item sets. Never replace
	-- main.modes.BUILD, call SetMode, or use the open build as an import target.
	local oldTitle = main.SetWindowTitleSubtext
	main.SetWindowTitleSubtext = function() end
	local ok, result = pcall(function()
		local detached = LoadModule("Modules/Build")
		assert(detached ~= main.modes.BUILD)
		detached.CloseBuild = function() error("detached build unavailable") end
		detached:Init(nil, "Regexile", nil)
		local tab = assert(detached.importTab)
		tab:ImportItemsAndSkills(character)
		tab:ImportPassiveTreeAndJewels(character)
		local xml = assert(detached:SaveDB("code"))
		return common.base64.encode(Deflate(xml)):gsub("+", "-"):gsub("/", "_")
	end)
	main.SetWindowTitleSubtext = oldTitle
	if not ok then error(result) end
	return result
end

local function discover(path)
	local file = io.open(path, "rb")
	if not file then return end
	local raw = file:read(513)
	file:close()
	if not raw or #raw > 512 then return end
	local info = json.decode(raw)
	if type(info) ~= "table" or info.version ~= 1 or type(info.port) ~= "number" or
		info.port % 1 ~= 0 or info.port < 1024 or info.port > 65535 or
		type(info.key) ~= "string" or #info.key ~= 64 or not info.key:match("^[a-f0-9]+$") or
		type(info.expires) ~= "number" or info.expires < os.time() or
		info.expires > os.time() + 125 then return end
	return info
end

local function localRequest(launch, url, header, body, callback)
	-- The stock DownloadPage uses the user's proxy and follows redirects.
	-- The local transport must stay on loopback even in those configurations.
	local script = [[
		local url, header, body = ...
		local curl = require("lcurl.safe")
		local chunks, size = {}, 0
		local easy = curl.easy()
		easy:setopt_url(url)
		easy:setopt(curl.OPT_PROXY, "")
		easy:setopt(curl.OPT_FOLLOWLOCATION, 0)
		if curl.OPT_TIMEOUT then easy:setopt(curl.OPT_TIMEOUT, 4) end
		easy:setopt(curl.OPT_HTTPHEADER, {header, "Content-Type: application/json"})
		if body then
			easy:setopt(curl.OPT_POST, true)
			easy:setopt(curl.OPT_POSTFIELDS, body)
		end
		easy:setopt_writefunction(function(chunk)
			size = size + #chunk
			if size > 512 then return false end
			chunks[#chunks+1] = chunk
			return true
		end)
		local _, err = easy:perform()
		local status = easy:getinfo(curl.INFO_RESPONSE_CODE)
		easy:close()
		if err or (status ~= 200 and status ~= 204) then return false, "" end
		return true, table.concat(chunks)
	]]
	local id = LaunchSubScript(script, "", "", url, header, body)
	if not id then callback(false, ""); return end
	launch.subScripts[id] = {type="DOWNLOAD",callback=callback}
end

-- The official PoB callback server still owns the authorization exchange.
-- Relay only its public browser URL out of the private Windows desktop.
local oauthBrowserRelay = [[
	local authorization, endpoint, header = ...
	local function ConPrintf() end
	local function Copy() end
	local function OpenURL(address)
		local curl = require("lcurl.safe")
		local easy = curl.easy()
		easy:setopt_url(endpoint)
		easy:setopt(curl.OPT_PROXY, "")
		easy:setopt(curl.OPT_FOLLOWLOCATION, 0)
		if curl.OPT_TIMEOUT then easy:setopt(curl.OPT_TIMEOUT, 4) end
		easy:setopt(curl.OPT_HTTPHEADER, {header, "Content-Type: text/plain"})
		easy:setopt(curl.OPT_POST, true)
		easy:setopt(curl.OPT_POSTFIELDS, address)
		easy:setopt_writefunction(function(chunk) return #chunk end)
		local _, err = easy:perform()
		local accepted = easy:getinfo(curl.INFO_RESPONSE_CODE) == 204
		easy:close()
		assert(not err and accepted)
	end
]]

local function authenticate(api, endpoint, header, callback)
	local nativeLaunch = LaunchSubScript
	local scheduled = false
	LaunchSubScript = function(script, vars, functions, authorization)
		if not script:find("OpenURL(url)", 1, true) or type(authorization) ~= "string" then return end
		scheduled = true
		return nativeLaunch(oauthBrowserRelay .. script, vars, functions, authorization, endpoint, header)
	end
	local ok = pcall(api.FetchAuthToken, api, function(_, err)
		local reason = "sign-in"
		if type(err) == "string" then
			if err:find("Timeout reached", 1, true) then reason = "login-expired"
			elseif err:find("OAuth state mismatch", 1, true) then reason = "login-state"
			elseif err:find("Response code:", 1, true) then reason = "login-server" end
		end
		callback(not err and api.authToken ~= nil, reason)
	end)
	LaunchSubScript = nativeLaunch
	if not ok or not scheduled then callback(false) end
end

function M.attach(launch)
	local background = os.getenv("REGEXILE_POB_BACKGROUND")
	local port = tonumber(os.getenv("REGEXILE_POB_PORT"))
	local path, incoming
	if background and port then
		incoming = { key = background, port = port, expires = os.time() + 120 }
	else
		local directory = os.getenv("LOCALAPPDATA")
		if not directory or directory == "" then return end
		path = directory .. "\\Regexile\\Companion\\" .. (background and "pob-background-request.json" or "pob-request.json")
	end
	if background then launch.CheckForUpdate = function() end end
	local original = launch.OnFrame
	local last, seen, busy = 0, nil, false

	local function tick()
		if busy or not launch.main or not launch.main.api or not launch.main.modes then return end
		local now = GetTime()
		if now - last < 500 then return end
		last = now
		local info = incoming or discover(path)
		if not info or info.key == seen or (background and background ~= info.key) then return end
		seen, busy = info.key, true
		local url = "http://127.0.0.1:" .. info.port
		local header = "Authorization: Bearer " .. info.key
		local function reply(value)
			busy = false
			if os.time() <= info.expires then
				localRequest(launch,url .. "/reply",header,json.encode(value),function() end)
			end
		end
		localRequest(launch,url .. "/request",header,nil,function(connected, body)
			if not connected or type(body) ~= "string" or #body > 384 then
				busy = false
				return
			end
			local request = json.decode(body)
			if type(request) ~= "table" or request.version ~= 1 or
				type(request.name) ~= "string" or #request.name > 48 or
				not request.name:match("^[A-Za-z0-9_]+$") then
				reply({error="unsupported-name"})
				return
			end
			local main = launch.main
			local triedLogin = false
			local function refresh()
				main.api:DownloadCharacter("poe2", request.name, function(body, reason, changed)
					if changed then main.api:UpdateMain() end
					if background and reason == main.api.ERROR_NO_AUTH and not triedLogin then
						triedLogin = true
						authenticate(main.api, url .. "/authorize", header, function(ok, reason)
							if not ok then reply({error=reason or "sign-in"}); return end
							main.api:UpdateMain()
							refresh()
						end)
						return
					end
					if reason or type(body) ~= "string" then
						reply({error=reason == main.api.ERROR_NO_AUTH and "sign-in" or "lookup-failed"})
						return
					end
					if os.time() > info.expires then busy = false; return end
					local data = json.decode(body)
					local character = type(data) == "table" and data.character
					if type(character) ~= "table" or character.name ~= request.name then
						reply({error="wrong-character"})
						return
					end
					local art
					if request.art == true then art = itemArt(character) end
					local ok, code = pcall(M.exportCharacter, main, character)
					if not ok or type(code) ~= "string" or #code > 1048576 then
						reply({error="export-failed"})
						return
					end
					reply({name=character.name, league=character.league, code=code, art=art})
				end)
			end
			refresh()
		end)
	end
	function launch:OnFrame(...)
		original(self, ...)
		if not pcall(tick) then busy = false end
	end
end

return M
