import { nextNairobiMidnight } from "../config/plans.js";

/**
 * Build a 402 INSUFFICIENT_CREDITS JSON payload.
 *
 * @param {any} user
 * @param {number} requiredCredits
 */
export function buildInsufficientCreditsPayload(user, requiredCredits) {
  return {
    code: "INSUFFICIENT_CREDITS",
    message: `You need ${requiredCredits} study credit${requiredCredits === 1 ? "" : "s"} for this action.`,
    creditsRemaining: Number(user?.dailyCreditsRemaining ?? 0),
    requiredCredits,
    resetAt: user?.creditsResetAt ?? nextNairobiMidnight().toISOString(),
    freeCreditsEligible: user?.freeCreditsEligible !== false,
  };
}

/**
 * Unified Daily Study Credit (DSC) middleware.
 *
 * @param {{ repos: ReturnType<typeof import("../repositories/index.js").createRepositories> }} deps
 */
export function createCreditsMiddleware({ repos }) {
  /**
   * @param {number | ((req: import("express").Request) => number)} costOrResolver
   * @param {{ deferDeduction?: boolean }} [options]
   * @returns {import("express").RequestHandler}
   */
  function requireCredits(costOrResolver, options = {}) {
    return async (req, res, next) => {
      try {
        const rawUser = req.user;
        if (!rawUser) {
          res.status(401).json({ code: "UNAUTHORIZED", message: "Please sign in to continue." });
          return;
        }
        const cost =
          typeof costOrResolver === "function" ? Number(costOrResolver(req)) : Number(costOrResolver);
        if (!Number.isFinite(cost) || cost <= 0) {
          next();
          return;
        }

        const user =
          typeof repos.users?.refreshCreditsAndPlan === "function"
            ? await repos.users.refreshCreditsAndPlan(rawUser, new Date())
            : rawUser;
        req.user = user;

        if (String(user?.role ?? "").toUpperCase() === "ADMIN") {
          req.creditDeduction = { cost: 0, deferred: false, refund: async () => user };
          next();
          return;
        }

        // What was actually taken. Refunds return exactly this, once, to the right balances.
        let used = null;
        const refundUsed = async () => {
          if (!used || typeof repos.users?.refundCredits !== "function") return req.user;
          const amounts = used;
          used = null;
          return repos.users.refundCredits(user.id, amounts);
        };

        if (options.deferDeduction) {
          // Tutor routes check MySQL cache first; deduction runs only on cache miss.
          req.creditDeduction = {
            cost,
            deferred: true,
            deduct: async () => {
              if (typeof repos.users?.deductCredits !== "function") return { ok: true, user };
              const result = await repos.users.deductCredits(user.id, cost);
              if (result.ok) used = { dailyUsed: result.dailyUsed, bonusUsed: result.bonusUsed };
              return result;
            },
            refund: refundUsed,
          };
          next();
          return;
        }

        if (typeof repos.users?.deductCredits === "function") {
          const { ok, user: updated, dailyUsed, bonusUsed } = await repos.users.deductCredits(
            user.id,
            cost,
          );
          if (!ok) {
            res.status(402).json(buildInsufficientCreditsPayload(updated ?? user, cost));
            return;
          }
          used = { dailyUsed, bonusUsed };
          req.user = updated ?? user;
          req.creditDeduction = {
            cost,
            deferred: false,
            refund: async () => {
              req.user = await refundUsed();
              return req.user;
            },
          };
        }
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  return { requireCredits };
}
