import { node, menuButton } from "./career-menu.js";
import { COSMETICS } from "./profile.js";
import { profileBadge } from "./profile-menu.js";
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

function standings(doc, rows, myId) {
  const section = node(doc, "section", undefined, "rivalsStandings");
  const head = node(doc, "div", undefined, "rivalsSectionHead");
  head.append(node(doc, "h2", "Friends leaderboard"));
  section.append(head);
  if (!rows.length) {
    section.append(
      node(
        doc,
        "p",
        "Play a round to post the first score, then share it with a friend.",
        "rivalsEmpty",
      ),
    );
    return section;
  }
  const own = rows.find((row) => row.id === myId);
  if (own) head.append(node(doc, "span", "Your rank #" + own.rank, "rivalsPlace"));
  if (rows.length > 8) {
    section.append(
      node(
        doc,
        "p",
        "Each shared link carries up to eight scores, including yours if you’ve played.",
        "rivalsNote",
      ),
    );
  }
  const table = node(doc, "table");
  table.setAttribute("aria-label", "Friends leaderboard for this course");
  const titles = table.createTHead().insertRow();
  for (const [i, label] of ["Rank", "Player", "Makes", "Precision"].entries()) {
    const th = node(doc, "th", label);
    th.scope = "col";
    if (i === 0) th.className = "rivalsRank";
    titles.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    if (row.id === myId) tr.className = "isMine";
    tr.insertCell().textContent = row.rank;
    const player = tr.insertCell();
    player.append(profileBadge(doc, row));
    if (row.id === myId) player.append(node(doc, "small", "You", "rivalsYou"));
    tr.insertCell().textContent = row.makes + "/5";
    tr.insertCell().textContent = row.precision;
  }
  section.append(table, node(doc, "p", "Ranked by makes, then precision.", "rivalsNote"));
  return section;
}

// Keep the native share call inside its initiating click; a blocked clipboard
// still leaves the complete invite available for manual selection.
async function sendBoard(doc, date, shareUrl, status, manual) {
  const nav = doc.defaultView.navigator;
  manual.replaceChildren();
  status.textContent = "";
  let url;
  try {
    url = String(typeof shareUrl === "function" ? shareUrl() : shareUrl);
    if (!/^https?:\/\//.test(url)) throw new Error("No board URL");
  } catch {
    status.textContent = "Couldn’t create this board link. Try again.";
    return;
  }
  const payload = {
    title: "Rimwake · Daily Five",
    text:
      "Take five shots on the " +
      formatDay(date) +
      " course. Send the board back after your round.",
    url,
  };
  try {
    if (nav.share && (!nav.canShare || nav.canShare(payload))) {
      await nav.share(payload);
      status.textContent = "Board shared.";
      return;
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
  }
  try {
    await nav.clipboard.writeText(url);
    status.textContent = "Board link copied. Send it to a friend.";
  } catch {
    const label = node(doc, "label", "Copy board link");
    const field = node(doc, "input");
    field.id = "rivalsBoardLink";
    field.type = "url";
    field.readOnly = true;
    field.value = url;
    label.append(field);
    manual.append(label);
    field.focus();
    field.select();
  }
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
    shareUrl,
    onPlay,
    onHome,
    onProfile,
    onDate,
    onToday,
  } = options;
  const doc = root.ownerDocument;
  const el = (tag, content, cls) => node(doc, tag, content, cls);
  const button = (label, run, cls) => menuButton(doc, label, run, cls);
  const sameDay = root.dataset.course === date;
  const focusId = root.contains(doc.activeElement) ? doc.activeElement.id : "";
  const openDetails = sameDay && root.querySelector(".rivalsRules")?.open;
  const previousField = root.querySelector(".rivalsManual input");
  const existingManual = sameDay && focusId && previousField?.closest(".rivalsManual");
  const sharedStatus = sameDay && focusId ? root.querySelector(".rivalsStatus")?.textContent : "";
  root.dataset.course = date;
  root.classList.add("rivalsRoom");
  const top = el("nav", undefined, "rivalsNav");
  top.setAttribute("aria-label", "Daily Five menu");
  const home = button("← Home", onHome);
  home.id = "rivalsHome";
  const locker = button("My profile", onProfile, "rivalsProfile");
  locker.id = "rivalsProfile";
  top.append(home, locker);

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
  const grades = results?.shots?.map((s, i) => gradeRivalsShot(date, i, s)) ?? [];
  const panel = el("section", undefined, "rivalsCourse");
  const intro = el("div", undefined, "rivalsCourseIntro");
  const copy = el("div", undefined, "rivalsCourseCopy");
  const title = el(
    "h2",
    results ? "Your round" : date === today ? "Today’s course" : "Archived course",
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
    for (const id of results.unlocked ?? []) {
      if (Object.hasOwn(COSMETICS, id)) feedback.push(COSMETICS[id].title + " unlocked");
    }
    const best = rows.find((r) => r.id === profile.id);
    if (best)
      feedback.push(
        (best.makes === results.makes && best.precision === results.precision
          ? "Rank #"
          : "Personal best still #") + best.rank,
      );
    if (feedback.length) report.append(el("p", feedback.join(" · ")));
    copy.append(report);
  } else {
    copy.append(el("p", "One shot from each of five spots.", "rivalsCourseCaption"));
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
      : rows.some((r) => r.id === profile.id) || results
        ? "Play again"
        : "Play five shots",
    onPlay,
    "rivalsPlay",
  );
  play.id = "rivalsPlay";
  const status = el("p", undefined, "rivalsStatus");
  status.setAttribute("role", "status");
  if (sharedStatus) status.textContent = sharedStatus;
  const manual = existingManual || el("div", undefined, "rivalsManual");
  const share = button(
    "Share board",
    () => sendBoard(doc, date, shareUrl, status, manual),
    "rivalsShare",
  );
  share.id = "rivalsShare";
  const postRound = results && !progress;
  (postRound ? share : play).classList.add("rivalsPrimary");
  actions.append(...(postRound ? [share, play] : [play, share]));
  panel.append(actions, status, manual);
  const details = el("details", undefined, "rivalsRules");
  details.open = Boolean(openDetails);
  const rules = el("summary", results ? "Shot breakdown & rules" : "Course details & rules");
  rules.id = "rivalsDetails";
  details.append(
    rules,
    list,
    el(
      "p",
      "A new course opens at midnight UTC. Everyone gets the same five spots and shooter on Medium. A make earns up to 100 precision. Center your aim and release near the middle of the band on jumpers and layups. Fully extend a dunk. Equal scores share a rank.",
    ),
    el(
      "p",
      "Share the board, then ask friends to send back their updated link. Each link carries up to eight personal bests.",
    ),
  );
  const board = standings(doc, rows, profile.id);
  root.replaceChildren(top, head);
  const notices = notice ? [notice] : [];
  if (date !== today) {
    const age = (Date.parse(today + "T00:00:00Z") - Date.parse(date + "T00:00:00Z")) / 86400000;
    notices.push(
      age >= 30
        ? "Archive course. Keep your link to revisit this board."
        : "Earlier course. Today’s course awards profile XP.",
    );
  }
  if (notices.length) {
    const message = el("p", notices.join(" "), "rivalsNotice");
    message.setAttribute("role", "status");
    root.append(message);
  }
  const body = el("div", undefined, "rivalsBody");
  const courseColumn = el("div", undefined, "rivalsCourseColumn");
  courseColumn.append(panel, details);
  body.append(courseColumn, board);
  root.append(body);
  if (date !== today && onToday) {
    const todayButton = button("Play today’s course", onToday, "rivalsToday");
    todayButton.id = "rivalsToday";
    root.append(todayButton);
  }
  if (focusId) doc.getElementById(focusId)?.focus({ preventScroll: true });
}
