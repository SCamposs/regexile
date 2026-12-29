-- A single-use, non-graphical host for Path of Building's original Launch.lua.
-- Its own API and callback server handle account access. No web credentials
-- are passed to the parent. The calculation host never loads these modules.
arg, __callbackTable__ = {}, {}
package.path = "./?.lua;./lua/?.lua;./lua/?/init.lua"
package.cpath = ""
print = function() end
dofile("_SimpleGraphic.def.lua")
local socket = require("socket")
local start = socket.gettime() - 1
function GetTime() return math.floor((socket.gettime() - start) * 1000) end
function GetScriptPath() return "." end
function GetRuntimePath() return "./lua" end
function GetUserPath() return "./userdata" end
function GetWorkDir() return "." end
Deflate = CompressBuild

-- The importer has no UI thread. Run queued PoB subscripts serially, after
-- their callers have registered OnSubFinished, preserving nil arguments.
local queue = {}
local function pack(...) return { n = select("#", ...), ... } end
function LaunchSubScript(script, _, _, ...)
    local fn = assert(loadstring(script, "PoB subscript"))
    setfenv(fn, setmetatable({}, { __index = _G }))
    local job = { fn = fn, args = pack(...) }
    queue[#queue+1] = job
    return job
end
function AbortSubScript(job) job.cancelled = true end
function IsSubScriptRunning(job) return not job.cancelled and not job.done end

dofile("Launch.lua")
local app = assert(__mainObject__)
dofile("regexile-link.lua").attach(app)
app:OnInit()
assert(not app.promptMsg)
app:OnFrame()
assert(not app.promptMsg and app.main.api and #queue > 0)
while #queue > 0 do
    local job = table.remove(queue, 1)
    if not job.cancelled then
        local result = pack(pcall(job.fn, unpack(job.args, 1, job.args.n)))
        job.done = true
        if result[1] then
            app:OnSubFinished(job, unpack(result, 2, result.n))
        else
            app:OnSubError(job, "PoB subscript failed")
        end
        assert(not app.promptMsg)
    end
end
