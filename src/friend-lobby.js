import { createFriendLink, readFriendOffer } from "./friend-link.js";

import { DIFFICULTIES } from "./engine.js";

const el = (id) => document.getElementById(id);
const MATCH_VERSION = 7;
const heading = (title) =>
  '<p class="smallCaps">Quick game · Head-to-head</p><h2>' + title + "</h2>";
const status = () => '<p class="lobbyStatus" id="friendStatus" role="status"></p>';
const announce = (msg) => {
  const line = el("friendStatus");
  if (line) line.textContent = msg;
};

function shareValue(field, button, isUrl) {
  button.onclick = async () => {
    const value = field.value;
    const payload = isUrl ? { title: "Rimwake · Play a friend", url: value } : { text: value };
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(payload))) {
        await navigator.share(payload);
        return;
      }
    } catch (error) {
      if (error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(value);
      if (field.isConnected) announce(isUrl ? "Invite copied." : "Reply copied.");
    } catch {
      if (!field.isConnected) return;
      field.focus();
      field.select();
      announce("Copy the selected text and send it to your friend.");
    }
  };
}

export function createFriendLobby({
  dialog,
  openChild,
  goBack,
  pickGame,
  teams,
  onStart,
  onMessage,
  onDrop,
}) {
  let current = null,
    timer;
  function stop() {
    clearTimeout(timer);
    const old = current;
    current = null;
    old?.link.close();
  }
  function home() {
    stop();
    dialog(
      heading("Play a friend") +
        '<div class="modeChoices"><button id="hostFriend"><b>Host a game</b><small>Send an invite</small></button>' +
        '<button id="joinFriend"><b>Join a game</b><small>Use a friend’s invite</small></button></div>',
    );
    el("hostFriend").onclick = () => openChild(host);
    el("joinFriend").onclick = () => openChild(join);
  }
  function failure(room, message) {
    if (current !== room) return;
    stop();
    if (room.live) {
      onDrop(room, message);
      return;
    }
    dialog(
      heading("Connection ended") +
        '<p id="friendStatus" role="status"></p><div class="buttons"><button class="primary" id="retryFriend">Back to friend games</button></div>',
    );
    announce(message);
    el("retryFriend").onclick = () => {
      if (!el("modalBack").hidden) goBack();
      else home();
    };
  }
  function begin(room) {
    clearTimeout(timer);
    room.live = true;
    onStart(room, room.fixture);
  }
  function roomFor(side) {
    stop();
    const room = { side, live: false };
    current = room;
    room.link = createFriendLink({
      onOpen() {
        if (current !== room) return;
        timer = setTimeout(
          () =>
            failure(
              room,
              "Your friend could not start the game. Reopen the current version on both devices and try again.",
            ),
          15000,
        );
        announce("Connected. Taking the floor…");
        if (side === 0) {
          const { home, away, quarterSeconds, difficulty, seed } = room.fixture;
          room.link.send({
            t: "fixture",
            version: MATCH_VERSION,
            home: home.id,
            away: away.id,
            quarterSeconds,
            seed,
            difficulty,
          });
        }
      },
      onMessage(m) {
        if (current !== room) return;
        if (room.live) {
          onMessage(room, m);
          return;
        }
        if (side === 1 && m.t === "fixture" && !room.fixture) {
          const home = teams.find((t) => t.id === m.home),
            away = teams.find((t) => t.id === m.away);
          if (
            m.version !== MATCH_VERSION ||
            !home ||
            !away ||
            home === away ||
            typeof m.difficulty !== "string" ||
            !Object.hasOwn(DIFFICULTIES, m.difficulty) ||
            ![45, 60, 90].includes(m.quarterSeconds) ||
            !Number.isInteger(m.seed) ||
            m.seed < 0 ||
            m.seed > 0xffffffff
          ) {
            failure(
              room,
              "The two game versions could not agree on a matchup. Refresh both and try again.",
            );
            return;
          }
          room.fixture = {
            home,
            away,
            quarterSeconds: m.quarterSeconds,
            difficulty: m.difficulty,
            seed: m.seed,
          };
          room.link.send({ t: "ready" });
        } else if (side === 0 && m.t === "ready") {
          room.link.send({ t: "tip" });
          begin(room);
        } else if (side === 1 && m.t === "tip" && room.fixture) begin(room);
      },
      onClose: (reason) => failure(room, reason),
    });
    return room;
  }
  async function host() {
    const room = roomFor(0);
    room.fixture = pickGame();
    dialog(
      heading("Host a game") +
        '<p id="friendMatchup"></p>' +
        '<p class="lobbyHint">Send the invite and keep this tab open. Your friend will send a reply code.</p>' +
        '<label for="friendOfferOut">1 · Invite link</label><input id="friendOfferOut" class="signalField" type="text" readonly placeholder="Creating invite…">' +
        '<button class="primary signalShare" id="shareOffer" disabled>Creating invite…</button>' +
        '<div id="friendReplyStep" hidden><label for="friendReplyIn">2 · Paste your friend’s reply</label>' +
        '<textarea id="friendReplyIn" class="signalField" rows="2" spellcheck="false" autocapitalize="off"></textarea>' +
        '<div class="buttons"><button class="primary" id="connectFriend" hidden>Connect &amp; play</button></div></div>' +
        status(),
    );
    const { home, away, quarterSeconds } = room.fixture;
    el("friendMatchup").textContent =
      home.name +
      " vs " +
      away.name +
      " · " +
      room.fixture.difficulty +
      " · " +
      quarterSeconds +
      "-second quarters";
    try {
      const url = await room.link.createOffer();
      if (current !== room) return;
      el("friendOfferOut").value = url;
      const share = el("shareOffer"),
        reply = el("friendReplyIn"),
        connect = el("connectFriend");
      el("friendReplyStep").hidden = false;
      share.textContent = "Share invite";
      share.disabled = false;
      shareValue(el("friendOfferOut"), share, true);
      const validate = () => {
        const hasReply = Boolean(reply.value.trim());
        connect.hidden = !hasReply;
        connect.disabled = !hasReply;
        share.classList.toggle("primary", !hasReply);
        share.classList.toggle("secondary", hasReply);
      };
      reply.oninput = () => {
        announce("");
        validate();
      };
      validate();
      announce("Invite ready.");
      connect.onclick = async () => {
        connect.disabled = true;
        reply.readOnly = true;
        share.disabled = true;
        connect.textContent = "Connecting…";
        try {
          await room.link.acceptAnswer(reply.value);
          if (current === room && !room.live) announce("Connecting the two courts…");
        } catch (error) {
          if (current !== room || room.live) return;
          announce(error.message);
          reply.readOnly = false;
          share.disabled = false;
          connect.textContent = "Connect & play";
          validate();
          reply.focus();
        }
      };
    } catch (error) {
      failure(room, error.message);
    }
  }
  function join(invite = "") {
    stop();
    dialog(
      heading("Join a game") +
        (invite
          ? "<p>Your friend invited you to take the other side of the court.</p>"
          : '<label for="friendOfferIn">Invite link</label><textarea id="friendOfferIn" class="signalField" rows="2" spellcheck="false" autocapitalize="off"></textarea>') +
        '<div class="buttons"><button class="primary" id="joinIncoming">Create reply</button></div>' +
        status(),
    );
    el("joinIncoming").onclick = async () => {
      const offer = readFriendOffer(invite || el("friendOfferIn").value);
      if (!offer) {
        announce("Paste the full invite from the host.");
        return;
      }
      const room = roomFor(1);
      el("joinIncoming").disabled = true;
      announce("Creating your reply…");
      try {
        const reply = await room.link.createAnswer(offer);
        if (current !== room || room.live) return;
        dialog(
          heading("Send your reply") +
            "<p>Send this code to the host. Keep this game open. Tipoff starts when they paste it.</p>" +
            '<label for="friendReplyOut">Reply code</label><input class="signalField" id="friendReplyOut" type="text" readonly>' +
            '<div class="buttons"><button class="primary" id="shareReply">Share reply</button></div>' +
            status(),
        );
        el("friendReplyOut").value = reply;
        shareValue(el("friendReplyOut"), el("shareReply"), false);
      } catch (error) {
        failure(room, error.message);
      }
    };
  }
  return {
    home,
    join,
    stop,
    dismiss() {
      if (current && !current.live) stop();
    },
  };
}
