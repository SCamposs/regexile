-- Pinned native headless host, launched from its src directory.
local function test()
	arg = {}
	package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
	package.cpath = "../runtime/?.dll"
	print = function() end
	dofile("HeadlessWrapper.lua")
	-- The upstream headless shim has a stub Deflate. Verify the generated
	-- XML here. The Node test compresses it for the real Regexile parser.
	Deflate = function(value) return value end
	loadBuildFromXML(io.read("*a"), "Build aberta de teste")
	local link = assert(loadfile("../../../desktop/pob/regexile-link.lua"))()
	local live = assert(build)
	local main = assert(__mainObject__.main)
	local before = assert(live:SaveDB("code"))
	local activeMode, activeBuild, itemTab, latestSpec = main.mode, main.modes.BUILD, live.itemsTab, live.spec
	local character = {
		name="QA_One", league="Standard", level=42, class="Ranger",
		equipment={{inventoryId="Helm",name="Synthetic Hood",baseType="Shabby Hood",typeLine="Shabby Hood",
			frameType=2,ilvl=42,identified=true,explicitMods={"+35 to maximum Life"}}},
		jewels={}, skills={},
		passives={jewel_data={}, hashes={}, specialisations={}, skill_overrides={}, quest_stats={}, mastery_effects={}},
	}
	link.exportCharacter(main,character)
	assert(main.mode == activeMode and main.modes.BUILD == activeBuild)
	assert(live.itemsTab == itemTab and live.spec == latestSpec)
	assert(live:SaveDB("code") == before, "The open build changed")
	assert(not pcall(link.exportCharacter,main,{name="Different"}))
	assert(live:SaveDB("code") == before, "Failure changed the open build")

	local json = require("dkjson")
	local ticket = json.encode({version=1,port=14001,key=string.rep("a",64),expires=os.time()+45})
	local oldOpen, oldEnv, oldTime, oldLaunch = io.open, os.getenv, GetTime, LaunchSubScript
	local oldDownload = main.api.DownloadCharacter
	local calls, queries = {}, 0
	os.getenv = function(key) if key=="LOCALAPPDATA" then return "C:\\Fixture" end return oldEnv(key) end
	io.open = function(path,mode)
		if path=="C:\\Fixture\\Regexile\\Companion\\pob-request.json" then
			return {read=function() return ticket end, close=function() end}
		end
		return oldOpen(path,mode)
	end
	GetTime = function() return 500 end
	LaunchSubScript = function(_, _, _, url, header, body)
		table.insert(calls,{url=url,header=header,body=body})
		return #calls
	end
	main.api.DownloadCharacter = function(self,realm,name,callback)
		assert(realm=="poe2" and name==character.name)
		queries=queries+1
		callback(json.encode({character=character}),nil,false)
	end
	local fakeLaunch={main=main,subScripts={},OnFrame=function() end}
	local exportCharacter = link.exportCharacter
	link.exportCharacter = function(...)
		local ok, result = pcall(exportCharacter, ...)
		if not ok then io.stderr:write(tostring(result), "\n"); error(result) end
		return result
	end
	link.attach(fakeLaunch)
	fakeLaunch:OnFrame()
	assert(#calls==1 and calls[1].url=="http://127.0.0.1:14001/request")
	assert(calls[1].header=="Authorization: Bearer "..string.rep("a",64))
	fakeLaunch.subScripts[1].callback(true,json.encode({version=1,name=character.name}))
	assert(#calls==2 and calls[2].url=="http://127.0.0.1:14001/reply" and queries==1)
	local response = json.decode(calls[2].body)
	assert(response.name==character.name and response.league==character.league
		and type(response.code)=="string", calls[2].body)
	io.open, os.getenv, GetTime, LaunchSubScript = oldOpen, oldEnv, oldTime, oldLaunch
	main.api.DownloadCharacter = oldDownload
	assert(live:SaveDB("code") == before, "The delegated refresh changed the open build")
	io.write(response.code)
end
local ok, message = xpcall(test, debug.traceback)
if not ok then io.stderr:write(tostring(message), "\n"); error("fixture failed") end
