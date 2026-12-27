const assertAmount = (amount) => {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000) throw new RangeError("amount_out_of_range");
};

export async function settleHostedRound({ store, wallet, gameSession, gameSlug, userId, roundId, stake, requestHash, play }) {
  assertAmount(stake);
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(gameSlug)) throw new TypeError("invalid_game_slug");
  if (!/^[A-Za-z0-9:_-]{1,60}$/.test(roundId)) throw new TypeError("invalid_round_id");
  if (typeof play !== "function") throw new TypeError("play_required");

  const debitRequestId = "round:" + roundId + ":debit";
  const creditRequestId = "round:" + roundId + ":credit";
  const round = await store.createOrGet({ gameSlug, userId, roundId, stake, requestHash, debitRequestId, creditRequestId });
  if (round.game_slug !== gameSlug || round.user_id !== userId || round.stake !== stake) throw new Error("round_identity_conflict");
  if (round.status === "settled") return { ...round.outcome, settled: true, duplicate: true };
  if (round.status === "refunded" || round.status === "cancelled") throw new Error("round_not_playable");

  if (round.status === "reserved") {
    const debit = await wallet.debit({ game_session: gameSession, amount: stake, request_id: debitRequestId, round_id: roundId });
    if (!debit?.ok) throw new Error("wallet_debit_unconfirmed");
    await store.markDebited(roundId, debitRequestId);
  }

  let current = await store.get(roundId);
  if (!current.outcome) {
    const outcome = await play();
    if (!outcome || !Number.isSafeInteger(outcome.payout) || outcome.payout < 0 || outcome.payout > 100_000_000) throw new Error("invalid_server_outcome");
    await store.saveOutcome(roundId, outcome);
    current = await store.get(roundId);
  }

  // The hosted-wallet API rejects zero-value transactions. A losing round is
  // settled from its durable outcome without issuing a zero-coin credit.
  if (current.outcome.payout > 0) {
    const credit = await wallet.credit({
      game_session: gameSession, amount: current.outcome.payout,
      request_id: creditRequestId, round_id: roundId
    });
    if (!credit?.ok) throw new Error("wallet_credit_unconfirmed");
  }
  await store.markSettled(roundId, creditRequestId);
  return { ...current.outcome, settled: true, duplicate: false };
}
