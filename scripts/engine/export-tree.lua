-- Build-time projection of the installed, pinned PoB2's 1.0 passive map.
arg = {}
package.path = "./?.lua;../runtime/lua/?.lua;../runtime/lua/?/init.lua"
package.cpath = "../runtime/?.dll"
print = function() end
dofile("HeadlessWrapper.lua")
assert(build and not __mainObject__.promptMsg, "PoB tree export startup failed")

local tree = assert(__mainObject__.main:LoadTree("1_0"), "Missing PoB2 1.0 tree")
local json = require("dkjson")
local nodes, byId, arcs = {}, {}, {}
local kind = {
  Normal = "Passive", Passive = "Passive", ClassStart = "Class start",
  AscendClassStart = "Ascendancy", Socket = "Jewel socket",
}

for _, value in pairs(tree.nodes) do
  if value.type ~= "OnlyImage" and value.x and value.y then
    local node = {
      id = value.id, name = value.dn or "", key = value.iname or tostring(value.id),
      x = value.x, y = value.y, type = kind[value.type] or value.type,
      stats = value.sd or {}, out = {}, links = value.linkedId,
      isFreeAllocate = value.isFreeAllocate or value.isQuestReward, isAttribute = value.isAttribute,
      planEligible = (value.type == "Normal" or value.type == "Notable" or value.type == "Keystone" or value.type == "Socket")
        and not (value.ascendancyName or value.isGrantedPassive or value.isMultipleChoiceVariant or value.isFreeAllocate or value.isQuestReward or value.isMastery),
    }
    if value.isSwitchable and node.planEligible then
      node.variants = {}
      for class, option in pairs(value.options) do
        node.variants[class] = { name = option.dn, stats = option.sd }
      end
    end
    table.insert(nodes, node)
    byId[node.id] = node
  end
end
table.sort(nodes, function(a, b) return a.id < b.id end)

local visible = {}
for _, connector in ipairs(tree.connectors) do
  visible[connector.nodeId1 .. ":" .. connector.nodeId2] = true
end

-- Ask PoB to pick the circle, radius and sweep. Capture them where PoB would
-- map an arc texture to its quad. The renderer can use the exact centreline.
tree.BuildArc = function(self, sweep, orbit, cx, cy, startAngle, connector, mirror)
  local start = startAngle - math.pi / 2 + (mirror and sweep or 0)
  table.insert(arcs, { cx, cy, self.orbitRadii[orbit + 1] * self.scaleImage, start, start + sweep })
end

local edgeArcs, done = {}, {}
local function endpointMatches(node, arc, index)
  local distance = math.abs(arc[1] + arc[3] * math.cos(arc[index]) - node.x)
    + math.abs(arc[2] + arc[3] * math.sin(arc[index]) - node.y)
  return distance < 0.001
end
for _, node in ipairs(nodes) do
  for _, connection in ipairs(tree.nodes[node.id].connections or {}) do
    local target = byId[connection.id]
    local a, b = node.id, connection.id
    local key = math.min(a, b) .. ":" .. math.max(a, b)
    if target and visible[a .. ":" .. b] and not done[key] then
      done[key] = true
      table.insert(node.out, b)
      arcs = {}
      tree:BuildConnector(tree.nodes[a], tree.nodes[b], connection)
      if #arcs > 0 then
        table.sort(arcs, function(left, right) return left[4] < right[4] end)
        local first, last = arcs[1], arcs[#arcs]
        assert((endpointMatches(node, first, 4) and endpointMatches(target, last, 5))
          or (endpointMatches(target, first, 4) and endpointMatches(node, last, 5)), "Invalid arc endpoints: " .. key)
        edgeArcs[key] = arcs
      end
    end
  end
  table.sort(node.out)
end
assert(#nodes > 4000 and next(edgeArcs), "Incomplete PoB tree export")
io.write(assert(json.encode({ version = "1.0.0", source = "pob2", nodes = nodes, arcs = edgeArcs })))
