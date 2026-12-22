-- Trusted bootstrap. No file name, Lua chunk or command comes from the request.
arg = {}
package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = "../runtime/?.dll"
local xml = io.read("*a")
local requestedPassives, payload = xml:match("^REGEXILE_TREE_CHECK:([%d,]*)\n(.*)$")
if requestedPassives then xml = payload end
local budget, objective, body = xml:match("^REGEXILE_PASSIVES:([1-5]):(%a+)\n(.*)$")
if budget then
  assert(objective == "damage" or objective == "defence", "objective")
  xml, budget = body, tonumber(budget)
end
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
  unresolvedPassives = {},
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
for id in (requestedPassives or ""):gmatch("%d+") do
  id = tonumber(id)
  if not spec.nodes[id] then table.insert(result.unresolvedPassives, id) end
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
    grantedItemId = index == 1 and group.sourceItem and group.sourceItem.id and tostring(group.sourceItem.id) or nil,
    grantedSlot = index == 1 and group.sourceItem and group.slot or nil,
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
local metrics = {"Life","EnergyShield","Spirit","FireResist","ColdResist","LightningResist","ChaosResist","AverageHit","TotalDPS","TotalEHP","Str","Dex","Int"}
local function finite(number)
  return type(number) == "number" and number == number and number < math.huge and number > -math.huge
end
for _, key in ipairs(metrics) do
  if finite(out[key]) then result.metrics[key] = out[key] end
end

if budget then
  -- Use the engine's path graph and the same temporary-node calculator used by
  -- its tree view. Only simulate ordinary shared points, without changing the build.
  local function regular(node)
    return node.type == "Normal" or node.type == "Notable" or node.type == "Keystone"
  end
  local function eligible(node)
    return regular(node) and not (node.alloc or node.ascendancyName or node.isGrantedPassive
      or node.isMultipleChoiceVariant or node.isSwitchable or node.isMastery or node.containJewelSocket
      or node.conqueredBy or (node.intuitiveLeapLikesAffecting and next(node.intuitiveLeapLikesAffecting)))
      and spec.tree.nodes[node.id]
  end
  local attributeVariants = {}
  local function allocation(node)
    if not node.isAttribute then return node end
    if attributeVariants[node.id] ~= nil then return attributeVariants[node.id] end
    -- Model Strength consistently. The engine's variant resolver attaches the
    -- chosen modifiers without allocating the node or changing the live build.
    local before = spec.hashOverrides[node.id]
    local index = spec:GetAttributeIndexForNodeId(node.id, "Strength")
    spec.hashOverrides[node.id] = nil
    spec:SwitchAttributeNode(node.id, index)
    local variant = spec.hashOverrides[node.id]
    spec.hashOverrides[node.id] = before
    attributeVariants[node.id] = variant or false
    return variant
  end
  local function linked(a, b)
    for _, neighbour in ipairs(a.linked) do if neighbour == b then return true end end
    return false
  end
  local routes = {}
  for id, node in pairs(spec.nodes) do
    local root = node.pathRoot
    if eligible(node) and node.path and node.pathDist and node.pathDist > 0 and node.pathDist <= budget
        and root and root.alloc and (root.allocMode or 0) == 0 and not root.ascendancyName
        and not root.isGrantedPassive and spec.tree.nodes[root.id] then
      local path, additions, attributes, previous = {root.id}, {}, {}, root
      local valid = #node.path == node.pathDist
      for index = #node.path, 1, -1 do
        local step = node.path[index]
        if not eligible(step) or not linked(previous, step) then valid = false break end
        local variant = allocation(step)
        if not variant then valid = false break end
        table.insert(path, step.id)
        if step.isAttribute then table.insert(attributes, step.id) end
        additions[variant] = true
        previous = step
      end
      if valid and previous == node then
        table.insert(routes, { nodeId = id, path = path, points = #path - 1, additions = additions, attributes = attributes,
          priority = node.type == "Normal" and 1 or 0 })
      end
    end
  end
  table.sort(routes, function(a, b)
    if a.points ~= b.points then return a.points < b.points end
    if a.priority ~= b.priority then return a.priority < b.priority end
    return a.nodeId < b.nodeId
  end)
  local maximum = 96
  local calculate, base = build.calcsTab:GetMiscCalculator()
  local ranked = {}
  local examined = math.min(#routes, maximum)
  local metric = objective == "defence" and "TotalEHP" or "TotalDPS"
  if not finite(base[metric]) or base[metric] <= 0 then
    metric = objective == "defence" and "Life" or "AverageHit"
  end
  for index = 1, examined do
    local route = routes[index]
    local after = calculate({ addNodes = route.additions }, false)
    local changes = {}
    for _, key in ipairs(metrics) do
      if finite(base[key]) and finite(after[key]) and finite(after[key] - base[key]) then
        changes[key] = after[key] - base[key]
      end
    end
    if finite(base[metric]) and base[metric] > 0 and changes[metric] and changes[metric] > 1e-6 then
      local percent = changes[metric] / base[metric] * 100
      local dps = finite(base.TotalDPS) and base.TotalDPS > 0 and changes.TotalDPS and changes.TotalDPS / base.TotalDPS * 100 or nil
      table.insert(ranked, { nodeId = route.nodeId, path = route.path, points = route.points,
        changes = changes, metric = metric, percent = percent, percentPerPoint = percent / route.points, attributes = route.attributes,
        dpsPercent = dps, dpsPercentPerPoint = dps and dps / route.points })
    end
  end
  table.sort(ranked, function(a, b)
    if a.percentPerPoint ~= b.percentPerPoint then return a.percentPerPoint > b.percentPerPoint end
    if a.points ~= b.points then return a.points < b.points end
    return a.nodeId < b.nodeId
  end)
  while #ranked > 8 do table.remove(ranked) end
  result.recommendations = { examined = examined, eligible = #routes, paths = ranked }
end
write(json.encode(result))
