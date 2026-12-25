-- Regexile extension for the PoE2 1.0 Reverie family. Only handle a complete
-- known ruleset. Match the imported roll, including pre-1.0 legacy copies.
local function readReverie(armour)
	if not armour or armour.title ~= "Reverie" or armour.baseName ~= "Shaman Mantle" then return end
	local required = {
		["Cannot use Life Flasks"] = true,
		["Non-Unique Life Flasks apply their Effects constantly"] = true,
		["Recovery from Life Flasks cannot be Instant"] = true,
		["Recovery from your Life Flasks cannot be applied to anything other than you"] = true,
	}
	local handled, less = {}
	for _, line in ipairs(armour.explicitModLines) do
		if not line.disabled and armour:CheckModLineVariant(line) then
			local text = line.line
			if required[text] then
				required[text], handled[line] = nil, true
			elseif text:match("%% less Life Flask Recovery$") then
				if less or not line.extra then return end
				if text:find("(", 1, true) then
					if not line.range then return end
					text = itemLib.applyRange(text, line.range, line.valueScalar, line.corruptedRange)
				end
				less = tonumber(text:match("^(%d+)%% less Life Flask Recovery$"))
				if not less or less < 40 or less > 70 then return end
				handled[line] = true
			end
		end
	end
	if less and not next(required) then return 1 - less / 100, handled end
end

-- A mana cost on use does not occur during continuous recovery. Unknown
-- recovery modifiers must still flag a partial estimate, even on an unticked flask.
local function supportedFlask(item)
	for _, lines in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
		for _, line in ipairs(lines) do
			if line.extra and not line.disabled and item:CheckModLineVariant(line)
				and not line.line:match("^Removes %d+%% of Life Recovered from Mana when used$") then
				return false
			end
		end
	end
	return item.flaskData.duration > 0
end
