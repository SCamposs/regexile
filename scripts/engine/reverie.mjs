import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";

// Only patch the embedded runtime. Fail closed on version or upstream code drift.
export function applyReverie(root) {
  const file=join(root,"src/Modules/CalcPerform.lua");
  const {revision}=JSON.parse(readFileSync(join(root,"runtime.json"),"utf8"));
  if(revision!=="e149e23ace8f0af29a50b385d0703c28b3b74701") throw new Error("Review Reverie against the new PoB2 version.");
  let source=readFileSync(file,"utf8").replaceAll("\r\n","\n");
  const extension=readFileSync(new URL("reverie.lua",import.meta.url),"utf8").replaceAll("\r\n","\n");
  if(source.includes(extension) && source.includes("env.regexileReverieLines = handledLines")) return;
  function patch(before,after) {
    if(source.split(before).length!==2) throw new Error("Review PoB2 flask integration: "+before);
    source=source.replace(before,()=>after);
  }
  patch("function calcs.perform(env, skipEHP)",extension+"\nfunction calcs.perform(env, skipEHP)");
  patch("local function calcFlaskRecovery(type, item)",`local flaskEffect = effectInc
	local reverie, handledLines = readReverie(env.player.itemList["Body Armour"])
	env.regexileReverieLines = nil
	local function calcFlaskRecovery(type, item, continuous)`);
  patch("if not item.flaskData[lType..", "if not continuous and not item.flaskData[lType..");
  patch("local instPerc = item.flaskData.instantPerc","local instPerc = continuous and 0 or item.flaskData.instantPerc");
  patch('if not (modDB:Flag(nil, type.."FlaskDoesNotApply")) then',`-- Keep recovery on the wearer. No instant portion, ward, ES or minion copy.
		if continuous then
			return flaskTotal / flaskDur * continuous
		end
		if not (modDB:Flag(nil, type.."FlaskDoesNotApply")) then`);
  patch("t_insert(orderedFlasks, item)","if not (reverie and item.base.flask.life) then t_insert(orderedFlasks, item) end");
  patch("-- Calculate charges early to enable usage of stats that depend on charge count",`-- Constant recovery does not trigger flask use, cost, guard or charge consumption.
	if reverie then
		local rate, count, supported = 0, 0, true
		local suppressed = modDB:Flag(nil, "CannotRecoverLifeOutsideLeech") or modDB:Flag(nil, "FlasksDoNotApplyToPlayer") or modDB:Flag(nil, "CannotGainLife")
		for item in pairs(env.itemSlotIndex or {}) do
			if item.type == "Flask" and item.base.flask.life and item.rarity ~= "UNIQUE" and item.rarity ~= "RELIC" then
				count = count + 1
				supported = supported and supportedFlask(item)
				if not suppressed and supported then
					local effect = 1 + (flaskEffect + item.flaskData.effectInc) / 100
					rate = m_max(rate, calcFlaskRecovery("Life", item, reverie) * effect)
				end
			end
		end
		-- Do not claim full coverage for unverified multi-flask stacking.
		if supported and count <= 1 then
			env.regexileReverieLines = handledLines
			modDB:NewMod("LifeRecovery", "BASE", rate, "Reverie")
			output.ReverieLifePerSecond = rate
		end
	end

	-- Calculate charges early to enable usage of stats that depend on charge count`);
  patch("calcs.defence(env, env.player)",`calcs.defence(env, env.player)
	if output.ReverieLifePerSecond then
		output.ReverieLifePerSecond = output.ReverieLifePerSecond * output.LifeRecoveryRateMod
	end`);
  writeFileSync(file,source);
}
