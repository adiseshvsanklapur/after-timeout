import { node, menuButton } from "./career-menu.js";
import { rivalsCourse, gradeRivalsShot } from "./rivals.js";
import { dailyTarget } from "./score-slip.js";

const courseDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const formatDay = (day) => courseDate.format(new Date(day + "T12:00:00Z"));

function courseMap(doc, course, grades, progress) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("class", "rivalsMap");
  svg.setAttribute("viewBox", "-120 -5 240 165");
  // The numbered sequence below supplies station names and results to assistive technology.
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  function shape(tag, attrs, content) {
    const element = doc.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (content !== undefined) element.textContent = content;
    svg.append(element);
  }
  shape("rect", { x: -110, y: 0, width: 220, height: 165, class: "courtFloor" });
  shape("rect", { x: -36, y: 0, width: 72, height: 85, class: "courtPaint" });
  shape("path", { d: "M-26.5 85a26.5 26.5 0 0 0 53 0 M-97 0v44a99.2 99.2 0 0 0 194 0V0", class: "courtLines" });
  shape("path", { d: "M-7 19.5h14 M3 23.5a3 3 0 1 0-6 0a3 3 0 1 0 6 0", class: "courtHoop" });
  for (const [i, station] of course.entries()) {
    const cx = station.practiceSpot.z * 14.7, cy = (14 - station.practiceSpot.x) * 14.7;
    const grade = grades[i];
    const lit = grade ? grade.made : i === progress;
    shape("circle", { cx, cy, r: 12, class: lit ? "shotSpot lit" : "shotSpot" });
    shape("text", { x: cx, y: cy + 0.8, "text-anchor": "middle", "dominant-baseline": "central", class: lit ? "lit" : "" },
      grade ? (grade.made ? "✓" : "×") : String(i + 1));
  }
  return svg;
}

export function mountRivalsMenu(root, options) {
  const {
    date,
    today,
    days = [],
    rows = [],
    profile,
    results,
    progress = 0,
    week = [],
    target,
    onShare,
    notice,
    rankedStatus = "",
    localPlay = false,
    onPlay,
    onHome,
    onLeaderboard,
    onDate,
    onToday,
  } = options;
  const doc = root.ownerDocument;
  const el = (tag, content, cls) => node(doc, tag, content, cls);
  const button = (label, run, cls) => menuButton(doc, label, run, cls);
  const sameDay = root.dataset.course === date;
  const focusId = root.contains(doc.activeElement) ? doc.activeElement.id : "";
  const openDetails = sameDay && root.querySelector(".rivalsRules")?.open;
  root.dataset.course = date;
  root.classList.add("rivalsRoom");
  const top = el("nav", undefined, "rivalsNav");
  top.setAttribute("aria-label", "Daily Five menu");
  const home = button("← Home", onHome);
  home.id = "rivalsHome";
  top.append(home);
  if (onLeaderboard) {
    const board = button("Leaderboard", onLeaderboard);
    board.id = "rivalsLeaderboard";
    top.append(board);
  }

  const archived = date !== today;
  const head = el("header", undefined, "rivalsHead");
  const heading = el("div");
  heading.append(el("p", (archived ? "Practice" : "Today") + " · " + formatDay(date) + " UTC", "challengeKicker"),
    el("h1", "Daily Five"));
  head.append(heading);
  const dates = [...new Set([today, date, ...days])].sort().reverse();

  const course = rivalsCourse(date);
  const best = rows.find((row) => row.id === profile.id);
  const grades = results?.shots?.map((s, i) => gradeRivalsShot(date, i, s)) ?? [];
  const panel = el("section", undefined, "rivalsCourse");
  const intro = el("div", undefined, "rivalsCourseIntro");
  const copy = el("div", undefined, "rivalsCourseCopy");
  const gotPerfect = best?.makes === 5 && best.precision === 500;
  if (results) {
    const report = el("div", undefined, "rivalsRound");
    copy.append(el("p", "Round complete", "challengeKicker"));
    report.append(el("h2", results.makes + "/5 made"), el("p", results.precision + " precision"));
    const feedback = [];
    if (results.improved) feedback.push("Personal best");
    if (results.gained) feedback.push("+" + results.gained + " XP");
    if (feedback.length) report.append(el("p", feedback.join(" · "), "rivalsReward"));
    if (results.unlocked?.length) report.append(el("p", "Unlocked " + results.unlocked.join(", "), "rivalsUnlock"));
    copy.append(report);
  } else {
    const perfect = gotPerfect && !progress && !target;
    const label = target ? "Score to beat" : progress ? "Up next · Shot " + (progress + 1) + " of 5"
      : perfect ? "Course mastered" : "Your target";
    const title = target ? target.makes + "/5 · " + target.precision + " precision"
      : progress ? course[progress].label : perfect ? "Perfect five" : dailyTarget(best);
    const caption = target
      ? "Make more shots, or tie on makes and beat their precision."
      : progress ? dailyTarget(best)
      : perfect ? "500/500 precision. A new course opens at midnight UTC."
      : best ? "Your best · " + best.makes + "/5 · " + best.precision + " precision."
      : "Take one shot from each of the five spots.";
    copy.append(el("p", label, "challengeKicker"), el("h2", title), el("p", caption, "rivalsCourseCaption"));
  }
  intro.append(copy, courseMap(doc, course, grades, progress));
  panel.append(intro);
  if (results) {
    const aim = el("div", undefined, "dailyTarget");
    if (target) {
      const tied = results.makes === target.makes && results.precision === target.precision;
      const ahead = results.makes > target.makes || (results.makes === target.makes && results.precision > target.precision);
      aim.append(el("small", ahead ? "Shared score beaten" : tied ? "Shared score tied" : "Score to beat"),
        el("b", target.makes + "/5 · " + target.precision + " precision"));
    } else aim.append(el("small", gotPerfect ? "Course mastered" : "Next target"), el("b", dailyTarget(best)));
    panel.append(aim);
  }
  const list = el("ol", undefined, "rivalsSequence");
  list.setAttribute("aria-label", "Five shooting spots in order");
  for (const [i, station] of course.entries()) {
    const item = el("li"),
      marker = el("span", i + 1, "rivalsMarker");
    marker.setAttribute("aria-hidden", "true");
    item.append(marker, el("span", station.label));
    if (grades[i]) {
      const grade = grades[i];
      const mark = el("span", grade.made ? "+" + grade.precision : "Miss", "rivalsGrade");
      mark.setAttribute(
        "aria-label",
        grade.made ? "Made for " + grade.precision + " precision" : "Missed",
      );
      item.append(mark);
    }
    list.append(item);
  }
  const actions = el("div", undefined, "rivalsActions");
  const playLabel = progress ? "Continue · Shot " + (progress + 1) + " of 5"
    : target && !results ? "Take the challenge" : archived ? "Practice five shots"
    : best || results ? "Play again" : "Play five shots";
  const play = button(playLabel, onPlay, "rivalsPlay challengePlay");
  play.id = "rivalsPlay";
  actions.append(play);
  if (onShare && (results || best)) {
    const share = button(results ? "Share my five ↗" : "Share my best ↗", () => onShare(results || best), "slipShare");
    share.id = "shareFive";
    actions.append(share);
  }
  panel.append(actions);
  if (best && results && (best.makes !== results.makes || best.precision !== results.precision)) {
    panel.append(
      el("p", "Your best · " + best.makes + "/5 · " + best.precision + " precision", "rivalsBest"),
    );
  }
  if (rankedStatus) {
    const line = el("p", rankedStatus, "rivalsStatus");
    line.setAttribute("role", "status");
    panel.append(line);
  }
  const details = el("details", undefined, "rivalsRules");
  details.open = Boolean(openDetails);
  const rules = el("summary", results ? "Shot breakdown & rules" : "Course details & rules");
  rules.id = "rivalsDetails";
  details.append(
    rules,
    list,
    el("p", localPlay
      ? "This round saves locally. Open the leaderboard to play ranked online for 10 XP plus 2 per make."
      : "Finish a ranked round for 10 XP plus 2 per make on the Daily Five leaderboard."),
    el(
      "p",
      "A new course opens at midnight UTC. Everyone shoots the same five spots on Medium. Each make earns up to 100 precision. Lift in the center of the backboard box for a precise jumper or layup. Fully extend a dunk.",
    ),
  );
  root.replaceChildren(top, head);
  const notices = notice ? [notice] : [];
  if (notices.length) {
    const message = el("p", notices.join(" "), "rivalsNotice");
    message.setAttribute("role", "status");
    root.append(message);
  }
  root.append(panel);
  if (archived && onToday) {
    const todayButton = button("Return to today’s course →", onToday, "rivalsToday");
    todayButton.id = "rivalsToday";
    root.append(todayButton);
  }
  if (week.length) {
    const strip = el("section", undefined, "dailyWeek");
    const count = week.filter(d => d.played).length;
    strip.setAttribute("aria-label", "Daily Five participation over the last seven UTC days");
    strip.append(el("h2", "Last seven days"), el("b", count + "/7 played"));
    const days = el("ol");
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
    for (const entry of week) {
      const cell = el("li", weekday.format(new Date(entry.day + "T12:00Z")));
      cell.classList.toggle("played", entry.played);
      cell.title = formatDay(entry.day) + (entry.played ? " · Played" : " · Unplayed");
      cell.setAttribute("aria-label", cell.title);
      if (entry.day === today) cell.setAttribute("aria-current", "date");
      cell.append(el("span", entry.played ? "✓" : "–"));
      days.append(cell);
    }
    strip.append(days);
    root.append(strip);
  }
  root.append(details);
  if (dates.length > 1) {
    const archive = el("div", undefined, "rivalsArchive");
    const label = el("label", "Course archive");
    label.htmlFor = "rivalsDate";
    const filter = el("select");
    filter.id = "rivalsDate";
    for (const day of dates) {
      const option = el("option", (day === today ? "Today · " : "") + formatDay(day));
      option.value = day;
      option.selected = day === date;
      filter.append(option);
    }
    filter.addEventListener("change", () => onDate(filter.value));
    archive.append(label, filter);
    root.append(archive);
  }
  if (focusId) doc.getElementById(focusId)?.focus({ preventScroll: true });
}
