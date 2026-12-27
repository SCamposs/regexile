-- Trusted bootstrap. No file name, Lua chunk or command comes from the request.
arg = {}
package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = "../runtime/?.dll"
local xml = io.read("*a")
local requestedPassives, payload = xml:match("^REGEXILE_TREE_CHECK:([%d,]*)\n(.*)$")
if requestedPassives then xml = payload end
local replacements, comparison = xml:match("^REGEXILE_GEAR:([%d,]*)\n(.*)$")
if replacements then xml = comparison end
local budget, objective, travelAttribute, body = xml:match("^REGEXILE_PASSIVES:([1-5]):(%a+):(%a+)\n(.*)$")
if budget then
  assert(objective == "damage" or objective == "defence", "objective")
  assert(travelAttribute == "Strength" or travelAttribute == "Dexterity" or travelAttribute == "Intelligence", "travelAttribute")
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

-- CalcSetup removes obsolete granted skills and reindexes surviving groups.
-- Track the actual tables before that pass, never names or user-supplied labels.
local originalGroups = {}
if replacements then
  local replaced = {}
  for id in replacements:gmatch("%d+") do replaced[tonumber(id)] = true end
  local skills = common.classes.SkillsTab
  local postLoad = skills.PostLoad
  skills.PostLoad = function(tab)
    if postLoad then postLoad(tab) end
    local items = tab.build.itemsTab
    for index, socketGroup in ipairs(tab.socketGroupList) do
      originalGroups[socketGroup] = index
      -- A replacement has a fresh item ID even if it grants the same skill.
      -- Preserve sockets only for a unique grant on the exact same slot.
      local slot = socketGroup.slot and items.slots[socketGroup.slot]
      local item = slot and replaced[slot.selItemId] and items.items[slot.selItemId]
      local gem = socketGroup.gemList[1]
      if item and gem and (socketGroup.source or ""):match("^Item:%d+:") then
        local match
        for _, grant in ipairs(item.grantedSkills or {}) do
          if grant.skillId == gem.skillId then
            if match then match = nil; break end
            match = grant
          end
        end
        if match then socketGroup.source = match.source end
      end
    end
  end
end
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
  originalGroup = originalGroups[group],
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
    local override = spec.hashOverrides[id]
    table.insert(result.passives, { id = id, weapon = spec.nodes[id].allocMode or 0,
      variant = override and override.variantEffectId or nil })
  end
end
for id in (requestedPassives or ""):gmatch("%d+") do
  id = tonumber(id)
  if not spec.nodes[id] then table.insert(result.unresolvedPassives, id) end
end

-- Use PoB's own selector order. A trigger gem may grant an active skill
-- and support its parent, while another support applies only to the trigger.
result.effects = {}
for index, active in ipairs(group and group.displaySkillList or {}) do
  local granted = active.activeEffect.grantedEffect
  local row = { index = index, id = granted.id, name = granted.name, supports = {} }
  for _, entry in ipairs(active.effectList or {}) do
    if entry.grantedEffect.support then
      for socket, gem in ipairs(group.gemList) do
        if entry.srcInstance == gem then
          table.insert(row.supports, { socket = socket, name = entry.grantedEffect.name })
        end
      end
    end
  end
  table.insert(result.effects, row)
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
local function missingCombatEffect(item, line)
  if env.regexileReverieLines and env.regexileReverieLines[line] then return false end
  if not line.extra or line.disabled or not item:CheckModLineVariant(line) then return false end
  -- This permission changes crafting limits only. The actual crafted affixes
  -- are separate lines and must still pass the normal checks.
  if line.rune and line.line == "Can have 1 additional Crafted Modifier" then return false end
  -- Mirror PoB2's GetActiveModListForSlotNum, including the Idol-only unlock.
  if line.bonded and item.GetActiveModListForSlotNum then
    return item.activeBondedState == "all" or (item.activeBondedState == "idol"
      and line.augmentType == "Idol" and not line.fromIdolUnlockSource)
  end
  return true
end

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
          if missingCombatEffect(item, line) then partial = true end
        end
      end
      table.insert(result.gear, { slot = name, itemId = tostring(item.id), partial = partial, nodeId = slot.nodeId })
    end
  end
end
local metrics = {"Life","EnergyShield","Spirit","FireResist","ColdResist","LightningResist","ChaosResist","AverageHit","TotalDPS","TotalEHP","Str","Dex","Int"}
if out.ReverieLifePerSecond then
  table.insert(metrics, "ReverieLifePerSecond")
  table.insert(metrics, "LifeRegenRecovery")
end
local function finite(number)
  return type(number) == "number" and number == number and number < math.huge and number > -math.huge
end
if replacements then
  for _, key in ipairs({"ReqStr","ReqInt","ReqDex","SpiritUnreserved"}) do
    if finite(out[key]) then result.metrics[key] = out[key] end
  end
end
if finite(out.LifeRegenRecovery) then result.metrics.LifeRegenRecovery = out.LifeRegenRecovery end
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
    -- PassiveSpec resolves class switches (e.g. Witch's Raw Destruction) on
    -- spec.nodes before calculation. Keep those nodes and their canonical IDs.
    return regular(node) and not (node.alloc or node.ascendancyName or node.isGrantedPassive
      or node.isFreeAllocate or node.isQuestReward or node.isMultipleChoiceVariant or node.isMastery or node.containJewelSocket
      or node.conqueredBy or (node.intuitiveLeapLikesAffecting and next(node.intuitiveLeapLikesAffecting)))
      and spec.tree.nodes[node.id]
  end
  local attributeVariants = {}
  local function allocation(node)
    if not node.isAttribute then return node end
    if attributeVariants[node.id] ~= nil then return attributeVariants[node.id] end
    -- The engine's variant resolver attaches the
    -- chosen modifiers without allocating the node or changing the live build.
    local before = spec.hashOverrides[node.id]
    local index = spec:GetAttributeIndexForNodeId(node.id, travelAttribute)
    if not index or index == 0 then return false end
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
  local function addRoute(node, prefix, alternative)
    local root = prefix.pathRoot
    if not root or not root.alloc or (root.allocMode or 0) ~= 0 or root.ascendancyName
        or root.isGrantedPassive or root.isQuestReward or not spec.tree.nodes[root.id] then return end
    local path, additions, attributes, previous = {root.id}, {}, {}, root
    for index = #prefix.path, alternative and 0 or 1, -1 do
      local step = index == 0 and node or prefix.path[index]
      if not eligible(step) or not linked(previous, step) then return end
      local variant = allocation(step)
      if not variant then return end
      table.insert(path, step.id)
      if step.isAttribute then table.insert(attributes, step.id) end
      additions[variant] = true
      previous = step
    end
    if previous == node and #path == node.pathDist + 1 then
      table.insert(routes, { nodeId = node.id, path = path, points = #path - 1, additions = additions,
        attributes = attributes, priority = node.type == "Normal" and 1 or 0, alternate = alternative and prefix.id or 0 })
    end
  end
  for _, node in pairs(spec.nodes) do
    if eligible(node) and node.path and node.pathDist and node.pathDist > 0 and node.pathDist <= budget then
      addRoute(node, node, false)
      -- PoB's BFS retains only one shortest path. For a class switch such as
      -- Raw Destruction this can pick travel instead of four damage nodes.
      -- Also try its other equally short PoB prefixes, within the same cap.
      if node.isSwitchable and node.pathDist > 1 and not node.variantRequirement and not node.unlockConstraint then
        for _, prefix in ipairs(node.linked) do
          if prefix ~= node.path[2] and prefix.path and prefix.pathDist == node.pathDist - 1
              and not prefix.unlockConstraint and not prefix.variantRequirement then
            addRoute(node, prefix, true)
          end
        end
      end
    end
  end
  table.sort(routes, function(a, b)
    if a.points ~= b.points then return a.points < b.points end
    if a.priority ~= b.priority then return a.priority < b.priority end
    if a.nodeId ~= b.nodeId then return a.nodeId < b.nodeId end
    return a.alternate < b.alternate
  end)
  local maximum = 96
  local calculate, base = build.calcsTab:GetMiscCalculator()
  local best, ranked = {}, {}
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
      if not best[route.nodeId] or best[route.nodeId].percent < percent then
        best[route.nodeId] = { nodeId = route.nodeId, path = route.path, points = route.points,
          changes = changes, metric = metric, percent = percent, percentPerPoint = percent / route.points, attributes = route.attributes,
          dpsPercent = dps, dpsPercentPerPoint = dps and dps / route.points }
      end
    end
  end
  for _, entry in pairs(best) do table.insert(ranked, entry) end
  table.sort(ranked, function(a, b)
    if a.percentPerPoint ~= b.percentPerPoint then return a.percentPerPoint > b.percentPerPoint end
    if a.points ~= b.points then return a.points < b.points end
    return a.nodeId < b.nodeId
  end)
  while #ranked > 8 do table.remove(ranked) end
  result.recommendations = { examined = examined, eligible = #routes, paths = ranked }
end
write(json.encode(result))
