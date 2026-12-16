import { node, menuButton } from "./career-menu.js";
import { rivalsCourse, gradeRivalsShot } from "./rivals.js";

const courseDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const formatDay = (day) => courseDate.format(new Date(day + "T12:00:00Z"));

function courseMap(doc, course, grades) {
  const canvas = node(doc, "canvas", undefined, "rivalsMap");
  canvas.width = 480;
  canvas.height = 330;
  // Course details lists each numbered spot and its result for screen readers.
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.setTransform(2, 0, 0, 2, canvas.width / 2, 10);
  const scale = 14.7;
  const courtY = (x) => (14 - x) * scale;
  const hoopY = courtY(12.4);
  const side = 7.47 * scale;
  ctx.fillStyle = "#1a3048";
  ctx.fillRect(-side, 0, 2 * side, 161);
  ctx.fillStyle = "#264761";
  ctx.fillRect(-2.45 * scale, 0, 4.9 * scale, 5.8 * scale);
  ctx.strokeStyle = "#68869d";
  ctx.lineWidth = 1;
  ctx.strokeRect(-side, 0, 2 * side, 14 * scale);
  ctx.strokeRect(-2.45 * scale, 0, 4.9 * scale, 5.8 * scale);
  ctx.beginPath();
  ctx.arc(0, 5.8 * scale, 1.8 * scale, 0, Math.PI);
  ctx.stroke();
  const radius = 6.75 * scale,
    angle = Math.acos(6.6 / 6.75);
  ctx.beginPath();
  ctx.moveTo(6.6 * scale, 0);
  ctx.arc(0, hoopY, radius, angle, Math.PI - angle);
  ctx.lineTo(-6.6 * scale, 0);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#f59b62";
  ctx.beginPath();
  ctx.moveTo(-7, hoopY - 4);
  ctx.lineTo(7, hoopY - 4);
  ctx.moveTo(3, hoopY);
  ctx.arc(0, hoopY, 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = "bold 19px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [i, station] of course.entries()) {
    const x = station.practiceSpot.z * scale,
      y = courtY(station.practiceSpot.x);
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, 2 * Math.PI);
    ctx.fillStyle = grades[i]?.made === false ? "#152337" : "#82d4ff";
    ctx.fill();
    ctx.strokeStyle = "#a9c8dd";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = grades[i]?.made === false ? "#f3f5fa" : "#101925";
    ctx.fillText(String(i + 1), x, y + 0.5);
  }
  return canvas;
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
      "A new course opens at midnight UTC. Everyone shoots the same five spots on Medium. Each make earns up to 100 precision. Center your aim and release in the band for a jumper or layup. Fully extend a dunk.",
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
  root.append(panel, details);
  if (date !== today && onToday) {
    const todayButton = button("Play today’s course", onToday, "rivalsToday");
    todayButton.id = "rivalsToday";
    root.append(todayButton);
  }
  if (focusId) doc.getElementById(focusId)?.focus({ preventScroll: true });
}
