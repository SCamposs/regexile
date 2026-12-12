-- Trusted bootstrap. No file name, Lua chunk or command comes from the request.
arg = {}
package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = "../runtime/?.dll"
local xml = io.read("*a")
assert(#xml <= 4194304, "input too large")
os.execute, os.remove, os.rename, io.popen = nil, nil, nil, nil
local open = io.open
io.open = function(path, mode)
  if mode and mode:match("[wa+]") then return nil end
  if path:match("^[/\\]") or path:find(":", 1, true) or path:find("..", 1, true) then return nil end
  return open(path, mode)
end
print = function() end
dofile("HeadlessWrapper.lua")
assert(build and not __mainObject__.promptMsg, "startup")
newBuild()
runCallback("OnFrame")
local json = require("dkjson")

-- Preload recognized historical trees when a build has inactive legacy specs.
-- Only literals from this list reach LoadTree, never a dynamic file name.
for _, version in ipairs({"0_1", "0_2", "0_3", "0_4", "0_5"}) do
  if xml:find('<Spec [^>]-treeVersion="' .. version .. '"') then
    __mainObject__.main:LoadTree(version)
  end
end
local loaders = {}
for _, name in ipairs({"BuildDisplayStats", "Calcs", "CalcSections", "ConfigOptions", "CalcBreakdown"}) do
  local path = "Modules/" .. name .. ".lua"
  loaders[path] = assert(loadfile(path))
end
local loaded = package.loaded
local write = io.write
io.open, io.lines, io.input, io.output, io.tmpfile = nil, nil, nil, nil, nil
loadstring, load, dofile, package.loadlib = nil, nil, nil, nil
loadfile = function(name) return assert(loaders[name], "module unavailable") end
require = function(name) return assert(loaded[name], "module unavailable") end

loadBuildFromXML(xml, "Comparison")
runCallback("OnFrame")
assert(build.calcsTab and not __mainObject__.promptMsg, "import")
local env = build.calcsTab.mainEnv
local out = build.calcsTab.mainOutput
local skill = env.player.mainSkill
local effect = skill.activeEffect
local group = build.skillsTab.socketGroupList[env.mainSocketGroup]
local source = effect.srcInstance
local spec = env.spec
local character = spec.tree.classes[spec.curClassId]
local ascendancy = character.classes[spec.curAscendClassId]
local gemIndex = 0
if group and group == skill.socketGroup and group.enabled then
  for index, gem in ipairs(group.gemList) do
    if gem == source and gem.enabled then gemIndex = index end
  end
end
local result = {
  skill = effect.grantedEffect.name,
  effectId = effect.grantedEffect.id or "",
  sourceIndex = gemIndex,
  gemId = source and source.gemData and source.gemData.gameId or "",
  variantId = source and source.gemData and source.gemData.variantId or "",
  mainActiveSkill = group and group.mainActiveSkill or 0,
  itemSetId = tostring(build.itemsTab.activeItemSetId),
  skillSetId = tostring(build.skillsTab.activeSkillSetId),
  treeId = tostring(build.treeTab.activeSpec),
  configSetId = tostring(build.configTab.activeConfigSetId),
  mainSkillId = tostring(env.mainSocketGroup),
  weaponSet = env.weaponSet,
  selectedWeaponSet = build.itemsTab.activeItemSet.weaponSet,
  level = build.characterLevel,
  classInternalId = tostring(character.integerId),
  ascendancyInternalId = ascendancy and ascendancy.internalId or "",
  passives = {},
  gems = {},
  gear = {},
  metrics = {},
}

-- Mirror PassiveSpec:Save. The requested XML can contain IDs that Load silently drops.
for id, node in pairs(spec.allocNodes) do
  if not (node.isGrantedPassive and node.isFreeAllocate) then
    table.insert(result.passives, { id = id, weapon = spec.nodes[id].allocMode or 0 })
  end
end

-- Compare the original sockets before temporary buffs, gem bonuses and corruption.
-- A support can load successfully and still be absent from the calculated effect list.
for index, gem in ipairs(group and group.gemList or {}) do
  local granted = gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
  local applied = false
  for _, entry in ipairs(skill.effectList or {}) do
    if entry.srcInstance == gem then applied = true end
  end
  table.insert(result.gems, {
    gemId = gem.gemData and gem.gemData.gameId or "",
    variantId = gem.gemData and gem.gemData.variantId or "",
    effectId = granted and granted.id or "",
    level = gem.level or 0, quality = gem.quality or 0,
    enabled = gem.enabled == true, support = granted and granted.support == true or false,
    applied = applied,
  })
end

-- Checking the selected slot alone misses dropped items and inactive weapons.
-- Record only entries the engine resolved and actually included in this calculation.
for name, slot in pairs(build.itemsTab.slots) do
  local item = build.itemsTab.items[slot.selItemId]
  if item and item.base and (not slot.weaponSet or slot.weaponSet == env.weaponSet)
      and build.itemsTab:IsItemValidForSlot(item, name) then
    local key = slot.weaponSet and baseWeaponSlotName(name) or name
    local applied = env.player.itemList[key]
    if applied and applied.id == item.id then
      local partial = false
      for _, lines in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
        for _, line in ipairs(lines) do
          if line.extra and item:CheckModLineVariant(line) then partial = true end
        end
      end
      table.insert(result.gear, { slot = name, itemId = tostring(item.id), partial = partial, nodeId = slot.nodeId })
    end
  end
end
for _, key in ipairs({"Life","EnergyShield","Spirit","FireResist","ColdResist","LightningResist","ChaosResist","AverageHit","TotalDPS","Str","Dex","Int"}) do
  if type(out[key]) == "number" then result.metrics[key] = out[key] end
end
write(json.encode(result))
