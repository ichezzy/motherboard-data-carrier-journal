/**
 * What a data carrier offers right now – the one next click and the line that says where things stand.
 * Pure rules, no Foundry, so they can be tested; the sheet turns them into words.
 */

/**
 * A player's view: at most one key.
 * @param {object} state
 * @param {{geteilt?: boolean}|null} state.attempt   the one decryption attempt, if there was one
 * @param {boolean} state.own         the attempt is this player's own
 * @param {boolean} state.destroyed
 * @param {string|null} state.block   why this player can't roll (entschluesselnSperre), null = can
 * @returns {{key: "roll"|"share"|null, line: "destroyed"|"onlyYou"|"shared"|"by"|"other"|"noCordex"|null, result: boolean}}
 *          result: the line may name the result – players never learn a result nobody shared
 */
export function playerStep({ attempt = null, own = false, destroyed = false, block = null } = {}) {
  const result = Boolean(attempt && (own || attempt.geteilt));
  if (destroyed) return { key: null, line: "destroyed", result };
  if (attempt) {
    if (own && !attempt.geteilt) return { key: "share", line: "onlyYou", result };
    if (attempt.geteilt) return { key: null, line: own ? "shared" : "by", result };
    return { key: null, line: "other", result };
  }
  if (!block) return { key: "roll", line: null, result: false };
  return { key: null, line: block === "keinCordex" ? "noCordex" : null, result: false };
}

/**
 * Short names for the row of players: the first word, as long as it says who is meant
 * (nobody else starts with it, and it is no article).
 * @param {string[]} names
 * @returns {string[]}
 */
export function shortNames(names) {
  const first = names.map(n => n.trim().split(/\s+/)[0] ?? "");
  return names.map((n, i) => (first[i].length > 3 && first.filter(f => f === first[i]).length === 1 ? first[i] : n));
}

/**
 * The GM's tag: what happened so far, and the filled button.
 * Nobody can open it yet → make the loot item (or open the one that is there); someone can → enter a roll made at the table
 * (a roll in Foundry comes in by itself); once there is a result the GM has nothing left to do.
 * @param {{attempt?: object|null, destroyed?: boolean, readers?: string[], shown?: string|null}} state
 *        readers: names of the players who can open the page · shown: result the GM set for everyone
 * @returns {{state: "destroyed"|"rolled"|"shown"|"waiting"|"unseen", key: "enter"|"loot"|null}}
 */
export function gmStep({ attempt = null, destroyed = false, readers = [], shown = null } = {}) {
  if (destroyed) return { state: "destroyed", key: null };
  if (attempt) return { state: "rolled", key: null };
  if (shown) return { state: "shown", key: "enter" };
  if (readers.length) return { state: "waiting", key: "enter" };
  return { state: "unseen", key: "loot" };
}
