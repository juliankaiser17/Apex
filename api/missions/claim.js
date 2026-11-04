// src/api/missions/claim.ts
import { createClient } from "@supabase/supabase-js";

// src/utils/mastery.ts
function getXPRequired(level) {
  if (level >= 100) return 56026;
  const l = Math.max(1, Math.floor(level));
  return Math.round(250 + 45 * Math.pow(l, 1.55));
}

// src/api/missions/claim.ts
var supabaseUrl = process.env.VITE_SUPABASE_URL || "https://nxrtnexhyieiszgglhbn.supabase.co";
var supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54cnRuZXhoeWllaXN6Z2dsaGJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MTExNTQsImV4cCI6MjEwMTQ4NzE1NH0.DJDskHmSI8BOTi9icFi8SP7EotGYhjgXQHIXcFJr-Ek";
var supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
var MISSION_RULES = {
  m1: { title: "Scan 1 car today", xpReward: 50, coinReward: 10 },
  m2: { title: "Identify 1 Rare or higher", xpReward: 100, coinReward: 20 },
  m3: { title: "Daily Login Bonus", xpReward: 25, coinReward: 5 },
  m4: { title: "Spot an SUV or Coupe", xpReward: 75, coinReward: 15 },
  m5: { title: "Scan a car you've never seen", xpReward: 200, coinReward: 50 },
  m6: { title: "Spot a car with 400+ HP", xpReward: 120, coinReward: 25 },
  m7: { title: "Spot an Aero or Tuned car", xpReward: 100, coinReward: 20 }
};
async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed: Must be POST." });
  }
  const { missionId } = req.body || {};
  if (!missionId || typeof missionId !== "string" || !MISSION_RULES[missionId]) {
    return res.status(400).json({ error: "Invalid or unknown missionId." });
  }
  const rule = MISSION_RULES[missionId];
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required to claim mission rewards." });
  }
  const token = authHeader.replace("Bearer ", "").trim();
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user?.id) {
    return res.status(401).json({ error: "Unauthorized: Invalid or expired session token." });
  }
  const userId = userData.user.id;
  const dbClient = supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false } }) : userClient;
  try {
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const claimKey = `mission_${today}_${missionId}`;
    const { data: existingClaims } = await dbClient.from("reward_claims").select("id").eq("user_id", userId).eq("claim_key", claimKey);
    if (existingClaims && existingClaims.length > 0) {
      return res.status(409).json({
        error: "Reward already claimed: This daily mission reward has already been redeemed today.",
        claimKey
      });
    }
    let satisfied = false;
    let reason = "";
    const startOfDay = /* @__PURE__ */ new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    switch (missionId) {
      case "m1": {
        const { count: garageCount } = await dbClient.from("garage").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("scanned_at", startOfDay.toISOString());
        if ((garageCount || 0) >= 1) {
          satisfied = true;
        } else {
          const { data: prof } = await dbClient.from("profiles").select("last_scan_at").eq("id", userId).single();
          if (prof?.last_scan_at && new Date(prof.last_scan_at) >= startOfDay) {
            satisfied = true;
          } else {
            reason = "You have not scanned a car today.";
          }
        }
        break;
      }
      case "m2": {
        const { count } = await dbClient.from("garage").select("id", { count: "exact", head: true }).eq("user_id", userId).in("rarity", ["rare", "epic", "legendary", "mythic"]);
        if ((count || 0) >= 1) {
          satisfied = true;
        } else {
          const { data: prof } = await dbClient.from("profiles").select("rarest_find").eq("id", userId).single();
          if (prof?.rarest_find && ["rare", "epic", "legendary", "mythic"].includes(prof.rarest_find)) {
            satisfied = true;
          } else {
            reason = "No vehicle of Rare or higher rarity found in your Garage.";
          }
        }
        break;
      }
      case "m3": {
        const { data: prof } = await dbClient.from("profiles").select("last_login_at, last_scan_at, streak_days").eq("id", userId).single();
        const todayActive = prof?.last_login_at && new Date(prof.last_login_at) >= startOfDay || prof?.last_scan_at && new Date(prof.last_scan_at) >= startOfDay;
        if (todayActive || prof?.streak_days && prof.streak_days >= 1) {
          satisfied = true;
        } else {
          reason = "Must have an active daily login today.";
        }
        break;
      }
      case "m4": {
        const { data: userCars } = await dbClient.from("garage").select("make, model, body_style").eq("user_id", userId);
        if (userCars && userCars.length > 0) {
          const coupeSuvRegex = /(suv|coupe|crossover|urus|cullinan|cayenne|macan|x5|x6|g63|gls|gle|q7|q8|dbx|purosangue|911|m4|m2|amg gt|huracan|458|488|f8|corvette|mustang|camaro|supra|gt-r|daytona)/i;
          satisfied = userCars.some(
            (c) => c.body_style && ["SUV", "Coupe"].includes(c.body_style) || coupeSuvRegex.test(c.model || "")
          );
        }
        if (!satisfied) {
          reason = "No qualifying SUV or Coupe spotted yet.";
        }
        break;
      }
      case "m5": {
        const { data: userCars } = await dbClient.from("garage").select("make, model").eq("user_id", userId);
        const distinctModels = new Set(
          (userCars || []).map((c) => `${c.make?.toLowerCase().trim()}_${c.model?.toLowerCase().trim()}`)
        );
        if (distinctModels.size >= 2) {
          satisfied = true;
        } else {
          const { data: prof } = await dbClient.from("profiles").select("total_spots").eq("id", userId).single();
          if ((prof?.total_spots || 0) >= 2) {
            satisfied = true;
          } else {
            reason = "Requires discovering at least 2 distinct vehicles.";
          }
        }
        break;
      }
      case "m6": {
        const { count } = await dbClient.from("garage").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("horsepower", 400);
        if ((count || 0) >= 1) {
          satisfied = true;
        } else {
          reason = "No vehicle pushing 400+ horsepower found in your Garage.";
        }
        break;
      }
      case "m7": {
        const { count } = await dbClient.from("garage").select("id", { count: "exact", head: true }).eq("user_id", userId).in("rarity", ["epic", "legendary", "mythic"]);
        if ((count || 0) >= 1) {
          satisfied = true;
        } else {
          reason = "No Aero, Tuned, or high-tier exotic vehicle found in your Garage.";
        }
        break;
      }
    }
    if (!satisfied) {
      return res.status(400).json({
        error: `Server validation rejected: ${reason}`,
        missionId,
        satisfied: false
      });
    }
    const { data: userProfile, error: profileErr } = await dbClient.from("profiles").select("xp, level, coins").eq("id", userId).single();
    if (profileErr || !userProfile) {
      return res.status(500).json({ error: "Failed to retrieve profile record." });
    }
    const currentCoins = userProfile.coins || 0;
    const newCoins = currentCoins + rule.coinReward;
    let newLevel = Math.max(1, Math.floor(userProfile.level || 1));
    let newXp = Math.max(0, userProfile.xp || 0) + rule.xpReward;
    while (newLevel < 100) {
      const needed = getXPRequired(newLevel);
      if (newXp >= needed) {
        newXp -= needed;
        newLevel += 1;
      } else {
        break;
      }
    }
    if (newLevel >= 100) {
      newLevel = 100;
      const maxReq = getXPRequired(100);
      if (newXp > maxReq) newXp = maxReq;
    }
    await dbClient.from("profiles").update({
      xp: newXp,
      coins: newCoins,
      level: newLevel
    }).eq("id", userId);
    await dbClient.from("reward_claims").insert([{
      user_id: userId,
      reward_type: "daily_mission",
      claim_key: claimKey,
      coins_awarded: rule.coinReward,
      xp_awarded: rule.xpReward
    }]);
    try {
      await dbClient.from("economy_ledger").insert([{
        user_id: userId,
        currency_type: "xp",
        amount: rule.xpReward,
        reason: `daily_mission_${missionId}`,
        balance_after: newXp
      }]);
    } catch (_) {
    }
    return res.status(200).json({
      success: true,
      missionId,
      xpAwarded: rule.xpReward,
      coinsAwarded: rule.coinReward,
      newXp,
      newCoins,
      newLevel,
      claimKey
    });
  } catch (err) {
    console.error("[api/missions/claim] Exception:", err);
    return res.status(500).json({ error: err?.message || "Server error claiming mission reward." });
  }
}
export {
  handler as default
};
