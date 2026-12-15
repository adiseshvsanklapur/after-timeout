import assert from "node:assert/strict";
import test from "node:test";
import { createFriendLink, readFriendOffer } from "../src/friend-link.js";

const sdp = [
  "v=0",
  "o=- 123 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "a=candidate:1 1 udp 1 host.local 4567 typ host",
  "",
].join("\r\n");

class TestPeer extends EventTarget {
  static instances = [];
  constructor() {
    super();
    TestPeer.instances.push(this);
    this.iceGatheringState = "complete";
    this.signalingState = "stable";
  }
  createDataChannel(label) {
    this.channel = {
      label,
      readyState: "connecting",
      bufferedAmount: 0,
      send: (data) => {
        this.lastSent = data;
      },
      close: () => {
        this.channel.readyState = "closed";
      },
    };
    return this.channel;
  }
  async createOffer() {
    return { type: "offer", sdp };
  }
  async createAnswer() {
    return { type: "answer", sdp };
  }
  async setLocalDescription(description) {
    this.localDescription = description;
    this.signalingState = description.type === "offer" ? "have-local-offer" : "stable";
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
    this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
  }
  close() {
    this.signalingState = "closed";
  }
}
const options = { Peer: TestPeer, locationHref: "https://test.example/after-timeout/?daily=1#old" };

test("one-use signals carry only the data session and are bound to their host", async (t) => {
  const host = createFriendLink(options);
  const guest = createFriendLink(options);
  const other = createFriendLink({ ...options, locationHref: "file:///a/local/folder/index.html" });
  t.after(() => {
    host.close();
    guest.close();
    other.close();
  });
  const invite = await host.createOffer();
  const publicInvite = await other.createOffer();
  assert.equal(new URL(publicInvite).origin, "https://adiseshvsanklapur.github.io");
  assert.equal(new URL(publicInvite).href.includes("local/folder"), false);
  assert.equal(new URL(invite).search, "");
  assert.equal(new URL(invite).pathname, "/after-timeout/");
  const token = readFriendOffer(invite);
  assert.ok(token.startsWith("RW1.o."));
  assert.equal(readFriendOffer(token), token);
  assert.equal(readFriendOffer("https://test.example/#friend=RW1.o.bad"), null);
  assert.equal(readFriendOffer("x".repeat(50000)), null);
  const reply = await guest.createAnswer(invite);
  assert.equal(readFriendOffer(reply), null);
  await assert.rejects(host.acceptAnswer(invite), /reply code/);
  await assert.rejects(other.acceptAnswer(reply), /another game/);
  await host.acceptAnswer(reply);
  await assert.rejects(host.acceptAnswer(reply), /original host/);
});

test("a connected channel delivers objects, bounds queued bytes and closes once", async (t) => {
  let opens = 0,
    callbacks = 0;
  const received = [];
  const host = createFriendLink({
    ...options,
    onOpen: () => opens++,
    onMessage: (packet) => received.push(packet),
    onClose: () => callbacks++,
  });
  t.after(() => host.close());
  assert.equal(host.send({ tick: 1 }), false);
  await host.createOffer();
  const peer = TestPeer.instances.at(-1),
    channel = peer.channel;
  channel.readyState = "open";
  channel.onopen();
  channel.onopen();
  assert.equal(opens, 1);
  assert.equal(host.connected, true);
  assert.equal(host.send({ type: "input", tick: 3 }), true);
  assert.deepEqual(JSON.parse(peer.lastSent), { type: "input", tick: 3 });
  channel.bufferedAmount = 200000;
  assert.equal(host.send({ tick: 4 }), false);
  channel.bufferedAmount = 0;
  peer.sctp = { maxMessageSize: 100 };
  assert.equal(host.send({ note: "é".repeat(60) }), false);
  for (const data of [
    '{"tick":3}',
    "broken",
    "null",
    "[]",
    '{"big":"' + "a".repeat(70000) + '"}',
  ]) {
    channel.onmessage({ data });
  }
  assert.deepEqual(received, [{ tick: 3 }]);
  channel.onclose();
  channel.onclose();
  assert.equal(callbacks, 1);
  assert.equal(host.connected, false);
  assert.equal(peer.signalingState, "closed");
});

test("cancelling gathering releases the peer and never publishes an empty invite", async () => {
  class Pending extends TestPeer {
    constructor() {
      super();
      this.iceGatheringState = "gathering";
    }
  }
  const host = createFriendLink({ ...options, Peer: Pending });
  const create = host.createOffer();
  await new Promise((resolve) => setTimeout(resolve, 0));
  host.close();
  await assert.rejects(create, /closed/);
  assert.equal(TestPeer.instances.at(-1).signalingState, "closed");
  class NoPath extends TestPeer {
    async createOffer() {
      return { type: "offer", sdp: "v=0\r\n" };
    }
  }
  await assert.rejects(
    createFriendLink({ ...options, Peer: NoPath }).createOffer(),
    /no direct connection/,
  );
});
