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

function courseMap(doc, course, grades) {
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
  shape("rect", { x: -110, y: 0, width: 220, height: 165, fill: "#383124", stroke: "#877e6e" });
  shape("rect", { x: -36, y: 0, width: 72, height: 85, fill: "#4d4332", stroke: "#877e6e" });
  shape("path", { d: "M-26.5 85a26.5 26.5 0 0 0 53 0 M-97 0v44a99.2 99.2 0 0 0 194 0V0",
    fill: "none", stroke: "#877e6e" });
  shape("path", { d: "M-7 19.5h14 M3 23.5a3 3 0 1 0-6 0a3 3 0 1 0 6 0",
    fill: "none", stroke: "#f59b62", "stroke-width": 2 });
  for (const [i, station] of course.entries()) {
    const x = station.practiceSpot.z * 14.7;
    const y = (14 - station.practiceSpot.x) * 14.7;
    const grade = grades[i];
    shape("circle", { cx: x, cy: y, r: 14, fill: grade?.made === false ? "#2b261c" : "#ffbb47", stroke: "#cbc0ab" });
    const mark = grade ? (grade.made ? "✓" : "×") : String(i + 1);
    shape("text", { x, y: y + 0.6, "text-anchor": "middle", "dominant-baseline": "central",
      fill: grade?.made === false ? "#f6f0df" : "#191917" }, mark);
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

  const head = el("header", undefined, "rivalsHead");
  head.append(el("h1", "Daily Five"));
  const dates = [...new Set([today, date, ...days])].sort().reverse();
  if (dates.length > 1) {
    const filter = el("select");
    filter.id = "rivalsDate";
    filter.setAttribute("aria-label", "Choose course date");
    for (const day of dates) {
      const option = el("option", (day === today ? "Today · " : "") + formatDay(day));
      option.value = day;
      option.selected = day === date;
      filter.append(option);
    }
    filter.addEventListener("change", () => onDate(filter.value));
    head.append(filter);
  } else {
    const time = el("time", formatDay(date));
    time.dateTime = date;
    head.append(time);
  }

  const course = rivalsCourse(date);
  const best = rows.find((row) => row.id === profile.id);
  const grades = results?.shots?.map((s, i) => gradeRivalsShot(date, i, s)) ?? [];
  const panel = el("section", undefined, "rivalsCourse");
  const intro = el("div", undefined, "rivalsCourseIntro");
  const copy = el("div", undefined, "rivalsCourseCopy");
  const title = el(
    "h2",
    results
      ? "Your round"
      : progress
        ? "Round in progress"
        : date === today
          ? "Today’s course"
          : "Archived course",
  );
  copy.append(title);
  if (results) {
    const report = el("div", undefined, "rivalsRound");
    const stat = (value, label) => {
      const block = el("div");
      block.append(el("b", value), el("small", label));
      return block;
    };
    report.append(stat(results.makes + "/5", "Makes"), stat(results.precision, "Precision"));
    const feedback = [];
    if (results.improved) feedback.push("Personal best");
    if (results.gained) feedback.push("+" + results.gained + " XP");
    if (feedback.length) report.append(el("p", feedback.join(" · ")));
    report.append(el("p", "✓ Make · × Miss"));
    copy.append(report);
    if (results.unlocked?.length) {
      copy.append(el("p", "Unlocked " + results.unlocked.join(", "), "rivalsUnlock"));
    }
  } else {
    const caption = progress
      ? progress + " of 5 shots taken."
      : "One shot from each of five spots.";
    copy.append(el("p", caption, "rivalsCourseCaption"));
  }
  intro.append(copy, courseMap(doc, course, grades));
  panel.append(intro);
  const aim = el("div", undefined, "dailyTarget");
  aim.append(el("small", "Next target"), el("b", dailyTarget(best)));
  panel.append(aim);
  if (target) {
    const tied = results && results.makes === target.makes && results.precision === target.precision;
    const ahead = results && (results.makes > target.makes ||
      (results.makes === target.makes && results.precision > target.precision));
    const label = tied ? "You tied the shared score" : ahead ? "You beat the shared score" : "Score to beat";
    panel.append(el("p", label + " · " + target.makes + "/5 · " + target.precision + " precision", "rivalsBest"));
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
  const play = button(
    progress
      ? "Continue · Shot " + (progress + 1) + " of 5"
      : best || results
        ? "Play again"
        : "Play five shots",
    onPlay,
    "rivalsPlay",
  );
  play.id = "rivalsPlay";
  actions.append(play);
  if (onShare && (results || best)) {
    const share = button(results ? "Share my five ↗" : "Share my best ↗", () => onShare(results || best), "slipShare");
    share.id = "shareFive";
    actions.append(share);
  }
  panel.append(actions);
  if (best && (!results || best.makes !== results.makes || best.precision !== results.precision)) {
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
    el(
      "p",
      "A new course opens at midnight UTC. Everyone shoots the same five spots on Medium. Each make earns up to 100 precision. Lift in the center of the backboard box for a precise jumper or layup. Fully extend a dunk.",
    ),
  );
  root.replaceChildren(top, head);
  const notices = notice ? [notice] : [];
  if (date !== today) {
    notices.push("Archived course · For practice.");
  }
  if (notices.length) {
    const message = el("p", notices.join(" "), "rivalsNotice");
    message.setAttribute("role", "status");
    root.append(message);
  }
  root.append(panel);
  if (week.length) {
    const strip = el("section", undefined, "dailyWeek");
    const count = week.filter(d => d.played).length;
    strip.setAttribute("aria-label", "Daily Five participation over the last seven UTC days");
    strip.append(el("h2", "Last seven days"), el("b", count + "/7"));
    const days = el("ol");
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
    for (const entry of week) {
      const cell = el("li", weekday.format(new Date(entry.day + "T12:00Z")));
      cell.classList.toggle("played", entry.played);
      cell.title = formatDay(entry.day) + (entry.played ? " · Played" : " · Unplayed");
      cell.setAttribute("aria-label", cell.title);
      cell.append(el("span", entry.played ? "●" : "○"));
      days.append(cell);
    }
    strip.append(days);
    root.append(strip);
  }
  root.append(details);
  if (date !== today && onToday) {
    const todayButton = button("Play today’s course", onToday, "rivalsToday");
    todayButton.id = "rivalsToday";
    root.append(todayButton);
  }
  if (focusId) doc.getElementById(focusId)?.focus({ preventScroll: true });
}
