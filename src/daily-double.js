// These slots track the two goals independently of Daily Five attendance
// and the optional bonus star. A replay can add a mark but can't erase one.
export function recordDailyDouble({
  attendance, id, startedAt, finishedAt = Date.now(), fixture, state, participated, heat,
}) {
  const start = new Date(startedAt);
  if (!id || !Number.isFinite(startedAt) || !Number.isFinite(start.valueOf()) ||
      !Number.isFinite(finishedAt) || finishedAt < startedAt) return null;
  const day = start.toISOString().slice(0, 10);
  const comebackKey = "double.comeback." + id;
  const heatKey = "double.heat." + id;
  if (heat) {
    if (!heat.run?.done) return null;
    if (heat.run.makes >= 3) attendance.mark(heatKey, day, startedAt, finishedAt);
  } else {
    if (fixture?.type !== "daily" || fixture.dateKey !== day || state?.phase !== "final") return null;
    if (participated && state.score[0] > state.score[1]) {
      attendance.mark(comebackKey, day, startedAt, finishedAt);
    }
  }

  // Attendance allows a short finish after midnight. Keep that credit on
  // the original day, but don't invite a player to complete an expired pair.
  if (finishedAt >= Date.parse(day) + 86400000) return null;
  const wins = attendance.week(comebackKey, day);
  const runs = attendance.week(heatKey, day);
  return {
    comeback: wins.at(-1).played,
    heat: runs.at(-1).played,
    days: wins.filter((win, i) => win.played && runs[i].played).length,
    next: heat ? "startToday" : "heat",
  };
}

function goal(done, label) {
  const mark = done ? '<b class="done" role="img" aria-label="Complete">✓</b>'
    : '<b role="img" aria-label="Still to do">○</b>';
  return '<span>' + mark + ' ' + label + '</span>';
}

export function dailyDoubleMarkup(progress) {
  if (!progress) return "";
  const { comeback, heat, days, next } = progress;
  const button = next === "heat"
    ? '<button type="button" data-act="heat">Play Heat Check'
    : '<button type="button" data-act="startToday">Play Comeback';
  return '<section class="dailyDouble" aria-label="Daily Double">' +
    '<div><strong>Daily Double ' + (Number(comeback) + Number(heat)) + '/2</strong>' +
    '<small>' + days + ' of last 7 days</small></div>' +
    '<div>' + goal(comeback, "Win Comeback") + goal(heat, "3 makes in one Heat Check") + '</div>' +
    button + ' <span aria-hidden="true">→</span></button></section>';
}
