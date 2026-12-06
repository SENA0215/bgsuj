
import { fb } from "./firebase-config.js";

const WORLD_ID = "main";
const VOICE_RADIUS = 18;

export class ProximityVoice {
  constructor(db, uid, getPosition, onStatus, onEnabledChange) {
    this.db = db;
    this.uid = uid;
    this.getPosition = getPosition;
    this.onStatus = onStatus;
    this.onEnabledChange = onEnabledChange;

    this.enabled = false;
    this.stream = null;
    this.players = [];
    this.sessions = new Map();
    this.rooms = new Map();

    const roomCollection = fb.collection(
      db, "worlds", WORLD_ID, "voiceRooms"
    );

    const roomQuery = fb.query(
      roomCollection,
      fb.where("members", "array-contains", uid)
    );

    this.unsubscribeRooms = fb.onSnapshot(
      roomQuery,
      snapshot => {
        snapshot.docChanges().forEach(change => {
          const id = change.doc.id;

          if (change.type === "removed") {
            this.rooms.delete(id);

            for (const [remoteUid, session] of this.sessions) {
              if (session.roomRef?.id === id) {
                this.closeSession(remoteUid, false);
              }
            }
          } else {
            this.rooms.set(id, {
              id,
              ...change.doc.data()
            });
          }
        });

        this.sync();
      },
      error => {
        console.error("音声ルーム取得エラー:", error);
        this.onStatus("通話接続情報を取得できませんでした");
      }
    );
  }

  distance(player) {
    const me = this.getPosition();

    return Math.hypot(
      me.x - player.x,
      me.z - player.z
    );
  }

  async enable() {
    if (this.enabled) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("このブラウザではマイクを利用できません。");
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });

    this.enabled = true;

    await this.onEnabledChange(true);

    this.onStatus("🎙️ 近距離ボイスチャットON");

    this.sync();
  }

  async disable() {
    if (!this.enabled) return;

    this.enabled = false;

    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;

    await this.onEnabledChange(false);

    for (const [remoteUid, session] of this.sessions) {
      this.closeSession(remoteUid, session.isCaller);
    }

    this.onStatus("マイクをOFFにしました");
  }

  updatePlayers(players) {
    this.players = players;
    this.sync();

    for (const [remoteUid, session] of this.sessions) {
      const player = this.players.find(p => p.uid === remoteUid);

      if (player && session.audio) {
        const distance = this.distance(player);

        session.audio.volume = Math.max(
          0,
          Math.min(1, 1 - distance / VOICE_RADIUS)
        );
      }
    }
  }

  attachPeer(remoteUid, session) {
    const pc = session.pc;

    for (const track of this.stream.getTracks()) {
      pc.addTrack(track, this.stream);
    }

    pc.ontrack = event => {
      let audio = session.audio;

      if (!audio) {
        audio = document.createElement("audio");
        audio.autoplay = true;
        audio.playsInline = true;
        audio.style.display = "none";

        document.body.appendChild(audio);
        session.audio = audio;
      }

      audio.srcObject = event.streams[0] ||
        new MediaStream([event.track]);

      audio.play().catch(() => {
        this.onStatus("音声再生には画面をタップしてください");
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        this.onStatus("🔊 " + remoteUid.slice(0, 7) + " と通話中");
      }

      if (pc.connectionState === "failed") {
        this.closeSession(remoteUid, session.isCaller);
      }
    };

    pc.onicecandidate = event => {
      if (!event.candidate || session.closed) return;

      const candidate = event.candidate.toJSON();

      if (!session.roomReady) {
        session.pendingLocal.push(candidate);
      } else {
        this.writeCandidate(session, candidate);
      }
    };
  }

  async writeCandidate(session, candidate) {
    if (session.closed || !session.roomRef) return;

    const subcollection = session.isCaller
      ? "callerCandidates"
      : "calleeCandidates";

    try {
      await fb.addDoc(
        fb.collection(session.roomRef, subcollection),
        { candidate }
      );
    } catch (error) {
      console.error("ICE送信エラー:", error);
    }
  }

  async flushLocal(session) {
    const queued = session.pendingLocal.splice(0);

    for (const candidate of queued) {
      await this.writeCandidate(session, candidate);
    }
  }

  listenCandidates(session, subcollection) {
    const candidatesRef = fb.collection(
      session.roomRef,
      subcollection
    );

    session.unsubscribeCandidates = fb.onSnapshot(
      candidatesRef,
      snapshot => {
        snapshot.docChanges().forEach(async change => {
          if (change.type !== "added") return;

          try {
            const candidate = new RTCIceCandidate(
              change.doc.data().candidate
            );

            if (session.pc.remoteDescription) {
              await session.pc.addIceCandidate(candidate);
            } else {
              session.pendingRemote.push(candidate);
            }
          } catch (error) {
            console.error("ICE受信エラー:", error);
          }
        });
      }
    );
  }

  async flushRemote(session) {
    const queued = session.pendingRemote.splice(0);

    for (const candidate of queued) {
      await session.pc.addIceCandidate(candidate);
    }
  }

  async createOutgoing(remote) {
    if (this.sessions.has(remote.uid)) return;

    const pc = new RTCPeerConnection({
      iceServers: [
        {
          urls: "stun:stun.l.google.com:19302"
        }
      ]
    });

    const session = {
      pc,
      isCaller: true,
      roomRef: null,
      roomReady: false,
      pendingLocal: [],
      pendingRemote: [],
      audio: null,
      closed: false
    };

    this.sessions.set(remote.uid, session);

    this.attachPeer(remote.uid, session);

    try {
      const roomRef = fb.doc(
        fb.collection(this.db, "worlds", WORLD_ID, "voiceRooms")
      );

      session.roomRef = roomRef;

      await fb.setDoc(roomRef, {
        caller: this.uid,
        callee: remote.uid,
        members: [this.uid, remote.uid],
        offer: null,
        answer: null,
        createdAtMs: Date.now(),
        createdAt: fb.serverTimestamp()
      });

      session.roomReady = true;
      await this.flushLocal(session);

      const offer = await pc.createOffer();

      await pc.setLocalDescription(offer);

      await fb.updateDoc(roomRef, {
        offer: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp
        },
        updatedAt: fb.serverTimestamp()
      });

      session.unsubscribeRoom = fb.onSnapshot(
        roomRef,
        async snapshot => {
          if (!snapshot.exists()) return;

          const data = snapshot.data();

          if (data.answer && !pc.currentRemoteDescription) {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(data.answer)
              );

              await this.flushRemote(session);
            } catch (error) {
              console.error("Answer設定エラー:", error);
            }
          }
        }
      );

      this.listenCandidates(session, "calleeCandidates");

      this.onStatus("相手の応答を待っています...");
    } catch (error) {
      console.error("通話開始エラー:", error);
      this.closeSession(remote.uid, true);
      this.onStatus("通話を開始できませんでした");
    }
  }

  async acceptIncoming(room) {
    const remoteUid = room.caller;

    if (this.sessions.has(remoteUid)) return;
    if (!room.offer) return;

    const pc = new RTCPeerConnection({
      iceServers: [
        {
          urls: "stun:stun.l.google.com:19302"
        }
      ]
    });

    const roomRef = fb.doc(
      this.db, "worlds", WORLD_ID, "voiceRooms", room.id
    );

    const session = {
      pc,
      isCaller: false,
      roomRef,
      roomReady: true,
      pendingLocal: [],
      pendingRemote: [],
      audio: null,
      closed: false
    };

    this.sessions.set(remoteUid, session);

    this.attachPeer(remoteUid, session);

    try {
      await pc.setRemoteDescription(
        new RTCSessionDescription(room.offer)
      );

      await this.flushRemote(session);

      this.listenCandidates(session, "callerCandidates");

      const answer = await pc.createAnswer();

      await pc.setLocalDescription(answer);

      await fb.updateDoc(roomRef, {
        answer: {
          type: pc.localDescription.type,
          sdp: pc.localDescription.sdp
        },
        updatedAt: fb.serverTimestamp()
      });

      this.onStatus("📞 近くの人に接続しています");
    } catch (error) {
      console.error("通話応答エラー:", error);
      this.closeSession(remoteUid, false);
    }
  }

  sync() {
    if (!this.enabled || !this.stream) return;

    for (const [remoteUid, session] of this.sessions) {
      const player = this.players.find(p => p.uid === remoteUid);

      if (
        !player ||
        !player.voiceEnabled ||
        this.distance(player) > VOICE_RADIUS
      ) {
        this.closeSession(remoteUid, session.isCaller);
      }
    }

    for (const player of this.players) {
      if (!player.voiceEnabled) continue;

      if (this.distance(player) > VOICE_RADIUS) continue;

      if (this.uid.localeCompare(player.uid) < 0) {
        this.createOutgoing(player);
      }
    }

    for (const room of this.rooms.values()) {
      if (room.callee !== this.uid || !room.offer) continue;

      const age = Date.now() - room.createdAtMs;

      if (age > 60000) continue;

      const player = this.players.find(
        p => p.uid === room.caller
      );

      if (!player || !player.voiceEnabled) continue;
      if (this.distance(player) > VOICE_RADIUS) continue;

      this.acceptIncoming(room);
    }
  }

  closeSession(remoteUid, deleteRoom = false) {
    const session = this.sessions.get(remoteUid);

    if (!session || session.closed) return;

    session.closed = true;

    session.unsubscribeRoom?.();
    session.unsubscribeCandidates?.();

    session.pc.ontrack = null;
    session.pc.onicecandidate = null;
    session.pc.close();

    if (session.audio) {
      session.audio.pause();
      session.audio.srcObject = null;
      session.audio.remove();
    }

    this.sessions.delete(remoteUid);

    if (deleteRoom && session.roomRef) {
      fb.deleteDoc(session.roomRef).catch(() => {});
    }
  }

  stop() {
    this.disable().catch(() => {});
    this.unsubscribeRooms?.();
  }
}
