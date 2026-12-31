import { useCallback, useEffect, useRef, useState } from "react";
import {
  cleanupRtcPeer,
  clearAllRtcPeers,
  joinRtcAsStudent,
  sendTeacherRtcOffer,
  submitStudentRtcAnswer,
  subscribeMyRtcPeer,
  subscribeRtcPeersForTeacher,
  updateStudentRtcCandidates,
  updateTeacherRtcCandidates,
} from "@/lib/liveRoomDb";

const RTC_CONFIG = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ],
};

function pickRecorderMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return candidates.find((t) => {
    try {
      return MediaRecorder.isTypeSupported(t);
    } catch {
      return false;
    }
  }) || "";
}

function safeParseArray(jsonStr) {
  if (!jsonStr || typeof jsonStr !== "string") return [];
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function makeRecordingFilename(classTitle) {
  const safeTitle = String(classTitle || "Live_Class")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "Live_Class";
  const now = new Date();
  const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}-${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
  return `EduMotion_${safeTitle}_${datePart}.webm`;
}

function triggerDownload(url, filename) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Native WebRTC broadcast + automatic MediaRecorder hook for Edumotion XI Live Classroom.
 * - Teacher: captures camera+mic, auto-starts MediaRecorder, broadcasts via Firestore signaling,
 *   supports live screen-share switching, and downloads .webm automatically on end.
 * - Student: auto-joins teacher broadcast when class is live with zero external links.
 */
export function useNativeLiveStream({
  batchId,
  classId,
  classTitle,
  classStatus,
  user,
  displayName,
  allowed,
  canManage,
}) {
  // Teacher media & recording state
  const [localStream, setLocalStream] = useState(null);
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [viewerCount, setViewerCount] = useState(0);
  const [lastRecording, setLastRecording] = useState(null); // { url, name, size }

  // Student remote playback state
  const [remoteStream, setRemoteStream] = useState(null);
  const [studentConnState, setStudentConnState] = useState("idle"); // "idle" | "waiting" | "connecting" | "live" | "reconnecting"
  const [retryToken, setRetryToken] = useState(0);

  // Refs for stable imperative lifecycle
  const cameraStreamRef = useRef(null);
  const cameraVideoTrackRef = useRef(null);
  const screenStreamRef = useRef(null);
  const recorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recMimeRef = useRef("video/webm");
  const recTimerRef = useRef(null);
  const recordingUrlRef = useRef("");

  // Teacher peer map: uid -> { pc, sessionId, answerApplied, localCandidates, remoteCount, pendingRemote, flushTimer }
  const teacherPeersRef = useRef(new Map());

  // Student peer refs
  const studentPcRef = useRef(null);
  const studentSessionRef = useRef("");
  const studentOfferAppliedRef = useRef(false);
  const studentLocalCandidatesRef = useRef([]);
  const studentRemoteCountRef = useRef(0);
  const studentPendingRemoteRef = useRef([]);
  const studentFlushTimerRef = useRef(null);
  const studentRejoinTimerRef = useRef(null);

  const recomputeViewerCount = useCallback(() => {
    let active = 0;
    teacherPeersRef.current.forEach((entry) => {
      const state = entry.pc?.connectionState;
      if (state === "connected" || state === "connecting" || state === "new") {
        active += 1;
      }
    });
    setViewerCount(active);
  }, []);

  const closeTeacherPeer = useCallback(
    (uid) => {
      const entry = teacherPeersRef.current.get(uid);
      if (!entry) return;
      if (entry.flushTimer) clearTimeout(entry.flushTimer);
      try {
        entry.pc.onicecandidate = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // Ignore close errors
      }
      teacherPeersRef.current.delete(uid);
      recomputeViewerCount();
    },
    [recomputeViewerCount]
  );

  const getCurrentVideoTrack = useCallback(() => {
    const screenTrack = screenStreamRef.current?.getVideoTracks?.()?.[0];
    if (screenTrack && screenTrack.readyState === "live") return screenTrack;
    const camTrack = cameraVideoTrackRef.current;
    if (camTrack && camTrack.readyState === "live") return camTrack;
    return null;
  }, []);

  const getCurrentAudioTrack = useCallback(() => {
    const t = cameraStreamRef.current?.getAudioTracks?.()?.[0];
    return t && t.readyState === "live" ? t : null;
  }, []);

  const replaceVideoTrackOnPeers = useCallback((newVideoTrack) => {
    if (!newVideoTrack) return;
    teacherPeersRef.current.forEach((entry) => {
      const senders = entry.pc.getSenders ? entry.pc.getSenders() : [];
      const videoSender = senders.find((s) => s.track?.kind === "video");
      if (videoSender) {
        videoSender.replaceTrack(newVideoTrack).catch(() => {});
      }
    });
  }, []);

  const stopRecordingInternal = useCallback(
    (autoDownload = true) => {
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      const recorder = recorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        setIsRecording(false);
        return Promise.resolve(null);
      }

      return new Promise((resolve) => {
        const handleDone = () => {
          recorderRef.current = null;
          setIsRecording(false);
          const chunks = recordedChunksRef.current;
          recordedChunksRef.current = [];
          if (!chunks.length) {
            resolve(null);
            return;
          }
          const mimeType = recMimeRef.current || "video/webm";
          const blob = new Blob(chunks, { type: mimeType });
          if (recordingUrlRef.current) {
            URL.revokeObjectURL(recordingUrlRef.current);
          }
          const url = URL.createObjectURL(blob);
          recordingUrlRef.current = url;
          const name = makeRecordingFilename(classTitle);
          const info = { url, name, size: blob.size };
          setLastRecording(info);
          if (autoDownload && blob.size > 0) {
            triggerDownload(url, name);
          }
          resolve(info);
        };
        recorder.addEventListener("stop", handleDone, { once: true });
        try {
          recorder.stop();
        } catch {
          handleDone();
        }
      });
    },
    [classTitle]
  );

  // ---------- Teacher: Start Camera + Auto Recording + Broadcast ----------
  const startBroadcast = useCallback(async () => {
    setMediaError("");
    if (!navigator?.mediaDevices?.getUserMedia) {
      setMediaError("Your browser does not support live camera broadcasting.");
      return false;
    }

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      // Fallback to audio-only if camera device isn't attached/available
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
          video: false,
        });
        setMediaError("Camera not available — broadcasting audio only.");
      } catch (audioErr) {
        const msg =
          audioErr?.name === "NotAllowedError" || err?.name === "NotAllowedError"
            ? "Camera & microphone permission denied. Please allow access in your browser bar."
            : "Could not access camera or microphone. Check your device and try again.";
        setMediaError(msg);
        return false;
      }
    }

    cameraStreamRef.current = stream;
    cameraVideoTrackRef.current = stream.getVideoTracks()[0] || null;
    setLocalStream(stream);
    setMicOn(stream.getAudioTracks().length > 0);
    setCamOn(stream.getVideoTracks().length > 0);
    setIsScreenSharing(false);
    setIsBroadcasting(true);

    // Automatically start local MediaRecorder on the live camera+mic stream
    if (typeof MediaRecorder !== "undefined") {
      try {
        recordedChunksRef.current = [];
        const mimeType = pickRecorderMimeType();
        recMimeRef.current = mimeType || "video/webm";
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            recordedChunksRef.current.push(event.data);
          }
        };
        recorder.start(1000);
        recorderRef.current = recorder;
        setRecSeconds(0);
        setIsRecording(true);
        if (recTimerRef.current) clearInterval(recTimerRef.current);
        recTimerRef.current = setInterval(() => {
          setRecSeconds((s) => s + 1);
        }, 1000);
      } catch {
        setMediaError("Live stream started, though auto-recording is unavailable on this browser.");
      }
    }

    return true;
  }, []);

  // ---------- Teacher: Stop Broadcast + Save/Download Recording ----------
  const stopBroadcast = useCallback(
    async ({ download = true } = {}) => {
      const savedRecording = await stopRecordingInternal(download);

      // Stop screen share if active
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }

      // Close all peer connections
      Array.from(teacherPeersRef.current.keys()).forEach((uid) => {
        closeTeacherPeer(uid);
      });

      // Stop camera & mic tracks
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
      cameraVideoTrackRef.current = null;

      setLocalStream(null);
      setIsBroadcasting(false);
      setIsScreenSharing(false);
      setViewerCount(0);

      await clearAllRtcPeers(batchId, classId);
      return savedRecording;
    },
    [batchId, classId, closeTeacherPeer, stopRecordingInternal]
  );

  // ---------- Teacher: Controls ----------
  const toggleMic = useCallback(() => {
    const audioTrack = cameraStreamRef.current?.getAudioTracks?.()?.[0];
    if (!audioTrack) return;
    audioTrack.enabled = !audioTrack.enabled;
    setMicOn(audioTrack.enabled);
  }, []);

  const toggleCam = useCallback(() => {
    const videoTrack = cameraVideoTrackRef.current;
    if (!videoTrack) return;
    videoTrack.enabled = !videoTrack.enabled;
    setCamOn(videoTrack.enabled);
  }, []);

  const stopScreenShareInternal = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const camTrack = cameraVideoTrackRef.current;
    if (camTrack) {
      replaceVideoTrackOnPeers(camTrack);
    }
    setLocalStream(cameraStreamRef.current || null);
    setIsScreenSharing(false);
  }, [replaceVideoTrackOnPeers]);

  const toggleScreenShare = useCallback(async () => {
    if (!isBroadcasting) return;
    if (isScreenSharing) {
      stopScreenShareInternal();
      return;
    }
    if (!navigator?.mediaDevices?.getDisplayMedia) {
      setMediaError("Screen sharing is not supported on this browser.");
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "always" },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      replaceVideoTrackOnPeers(screenTrack);

      // Build preview stream for teacher so they see their shared screen
      const previewTracks = [screenTrack];
      const audioTrack = getCurrentAudioTrack();
      if (audioTrack) previewTracks.push(audioTrack);
      setLocalStream(new MediaStream(previewTracks));
      setIsScreenSharing(true);

      screenTrack.onended = () => {
        stopScreenShareInternal();
      };
    } catch {
      // User cancelled screen picker — ignore quietly
    }
  }, [getCurrentAudioTrack, isBroadcasting, isScreenSharing, replaceVideoTrackOnPeers, stopScreenShareInternal]);

  const downloadLastRecording = useCallback(() => {
    if (lastRecording?.url && lastRecording?.name) {
      triggerDownload(lastRecording.url, lastRecording.name);
    }
  }, [lastRecording]);

  // ---------- Teacher: Signaling Subscription ----------
  useEffect(() => {
    if (!allowed || !canManage || !isBroadcasting || !batchId || !classId) return undefined;

    const unsub = subscribeRtcPeersForTeacher(
      batchId,
      classId,
      async (peers) => {
        const presentUids = new Set();

        for (const peerDoc of peers) {
          const uid = peerDoc.uid || peerDoc.id;
          if (!uid) continue;
          presentUids.add(uid);

          if (peerDoc.status === "closed") {
            closeTeacherPeer(uid);
            continue;
          }

          let entry = teacherPeersRef.current.get(uid);

          // New student joining OR student reconnected with a new sessionId
          if (peerDoc.status === "waiting" && (!entry || entry.sessionId !== peerDoc.sessionId)) {
            if (entry) closeTeacherPeer(uid);

            const pc = new RTCPeerConnection(RTC_CONFIG);
            const activeVideo = getCurrentVideoTrack();
            const activeAudio = getCurrentAudioTrack();
            if (activeAudio) pc.addTrack(activeAudio, cameraStreamRef.current || new MediaStream([activeAudio]));
            if (activeVideo) {
              const streamOwner = screenStreamRef.current?.getVideoTracks()?.[0] === activeVideo
                ? screenStreamRef.current
                : cameraStreamRef.current;
              pc.addTrack(activeVideo, streamOwner || new MediaStream([activeVideo]));
            }

            const newEntry = {
              pc,
              sessionId: peerDoc.sessionId,
              answerApplied: false,
              localCandidates: [],
              remoteCount: 0,
              pendingRemote: [],
              flushTimer: null,
              offerSent: false,
            };
            teacherPeersRef.current.set(uid, newEntry);
            recomputeViewerCount();

            const scheduleCandidateFlush = () => {
              if (!newEntry.offerSent) return;
              if (newEntry.flushTimer) clearTimeout(newEntry.flushTimer);
              newEntry.flushTimer = setTimeout(() => {
                if (teacherPeersRef.current.get(uid) !== newEntry) return;
                const status =
                  pc.connectionState === "connected" ? "connected" : "offering";
                updateTeacherRtcCandidates(
                  batchId,
                  classId,
                  uid,
                  newEntry.localCandidates,
                  status
                );
              }, 250);
            };

            pc.onicecandidate = (e) => {
              if (e.candidate) {
                newEntry.localCandidates.push(e.candidate.toJSON());
                scheduleCandidateFlush();
              }
            };

            pc.onconnectionstatechange = () => {
              recomputeViewerCount();
              if (pc.connectionState === "connected") {
                updateTeacherRtcCandidates(
                  batchId,
                  classId,
                  uid,
                  newEntry.localCandidates,
                  "connected"
                );
              } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
                if (teacherPeersRef.current.get(uid) === newEntry) {
                  closeTeacherPeer(uid);
                }
              }
            };

            try {
              const offer = await pc.createOffer();
              if (teacherPeersRef.current.get(uid) !== newEntry) continue;
              await pc.setLocalDescription(offer);
              // Give local ICE gatherer a brief moment to pack initial candidates
              await new Promise((r) => setTimeout(r, 180));
              if (teacherPeersRef.current.get(uid) !== newEntry) continue;
              newEntry.offerSent = true;
              await sendTeacherRtcOffer(batchId, classId, uid, {
                offerSdp: JSON.stringify(pc.localDescription),
                candidates: newEntry.localCandidates,
                status: "offering",
              });
            } catch {
              closeTeacherPeer(uid);
            }
            continue;
          }

          // Existing session: apply SDP answer + trickle student ICE candidates
          if (entry && entry.sessionId === peerDoc.sessionId) {
            if (peerDoc.answerSdp && !entry.answerApplied) {
              try {
                const desc = JSON.parse(peerDoc.answerSdp);
                await entry.pc.setRemoteDescription(new RTCSessionDescription(desc));
                entry.answerApplied = true;
                while (entry.pendingRemote.length > 0) {
                  const cand = entry.pendingRemote.shift();
                  await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }
              } catch {
                // Ignore malformed or duplicate SDP answers
              }
            }

            const incomingCandidates = safeParseArray(peerDoc.studentCandidatesJson);
            if (incomingCandidates.length > entry.remoteCount) {
              const slice = incomingCandidates.slice(entry.remoteCount);
              entry.remoteCount = incomingCandidates.length;
              for (const cand of slice) {
                if (entry.answerApplied) {
                  await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                } else {
                  entry.pendingRemote.push(cand);
                }
              }
            }
          }
        }

        // Remove local PCs for peers deleted from Firestore
        Array.from(teacherPeersRef.current.keys()).forEach((uid) => {
          if (!presentUids.has(uid)) {
            closeTeacherPeer(uid);
          }
        });
      },
      () => {}
    );

    return () => {
      unsub();
    };
  }, [
    allowed,
    batchId,
    canManage,
    classId,
    closeTeacherPeer,
    getCurrentAudioTrack,
    getCurrentVideoTrack,
    isBroadcasting,
    recomputeViewerCount,
  ]);

  // ---------- Student: Auto-join Teacher Broadcast ----------
  useEffect(() => {
    if (!allowed || canManage || !user?.uid || !batchId || !classId) return undefined;

    if (classStatus !== "live") {
      setStudentConnState("idle");
      setRemoteStream(null);
      if (studentPcRef.current) {
        try {
          studentPcRef.current.close();
        } catch {
          // Ignore close error
        }
        studentPcRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
    const sessionId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    studentSessionRef.current = sessionId;
    studentOfferAppliedRef.current = false;
    studentLocalCandidatesRef.current = [];
    studentRemoteCountRef.current = 0;
    studentPendingRemoteRef.current = [];
    setStudentConnState("waiting");

    const closeStudentPc = () => {
      if (studentFlushTimerRef.current) {
        clearTimeout(studentFlushTimerRef.current);
        studentFlushTimerRef.current = null;
      }
      if (studentPcRef.current) {
        try {
          studentPcRef.current.onicecandidate = null;
          studentPcRef.current.ontrack = null;
          studentPcRef.current.onconnectionstatechange = null;
          studentPcRef.current.close();
        } catch {
          // Ignore close error
        }
        studentPcRef.current = null;
      }
    };

    const incomingMediaStream = new MediaStream();
    let unsub = () => {};

    (async () => {
      try {
        await joinRtcAsStudent(batchId, classId, user, {
          studentName: displayName,
          sessionId,
        });
      } catch {
        if (!cancelled) setStudentConnState("reconnecting");
        return;
      }
      if (cancelled) return;

      unsub = subscribeMyRtcPeer(
        batchId,
        classId,
        user.uid,
        async (peerDoc) => {
          if (cancelled) return;
          if (!peerDoc || peerDoc.status === "closed") {
            closeStudentPc();
            setRemoteStream(null);
            setStudentConnState("waiting");
            if (!studentRejoinTimerRef.current && !cancelled) {
              studentRejoinTimerRef.current = setTimeout(() => {
                studentRejoinTimerRef.current = null;
                if (!cancelled) setRetryToken((t) => t + 1);
              }, 1800);
            }
            return;
          }

          if (peerDoc.sessionId !== sessionId) return;

          // Handle incoming offer from teacher
          if (peerDoc.offerSdp && !studentOfferAppliedRef.current) {
            studentOfferAppliedRef.current = true;
            setStudentConnState("connecting");
            const pc = new RTCPeerConnection(RTC_CONFIG);
            studentPcRef.current = pc;

            pc.ontrack = (e) => {
              if (e.streams && e.streams[0]) {
                setRemoteStream(e.streams[0]);
              } else {
                incomingMediaStream.addTrack(e.track);
                setRemoteStream(new MediaStream(incomingMediaStream.getTracks()));
              }
              setStudentConnState("live");
            };

            const scheduleFlush = () => {
              if (studentFlushTimerRef.current) clearTimeout(studentFlushTimerRef.current);
              studentFlushTimerRef.current = setTimeout(() => {
                if (cancelled || studentPcRef.current !== pc) return;
                updateStudentRtcCandidates(batchId, classId, user.uid, {
                  studentName: displayName,
                  candidates: studentLocalCandidatesRef.current,
                });
              }, 250);
            };

            pc.onicecandidate = (e) => {
              if (e.candidate) {
                studentLocalCandidatesRef.current.push(e.candidate.toJSON());
                scheduleFlush();
              }
            };

            pc.onconnectionstatechange = () => {
              if (cancelled || studentPcRef.current !== pc) return;
              if (pc.connectionState === "connected") {
                setStudentConnState("live");
              } else if (pc.connectionState === "connecting") {
                setStudentConnState("connecting");
              } else if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
                setStudentConnState("reconnecting");
              }
            };

            try {
              const offerDesc = JSON.parse(peerDoc.offerSdp);
              await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));

              // Apply any teacher candidates already queued
              const initialTeacherCands = safeParseArray(peerDoc.teacherCandidatesJson);
              studentRemoteCountRef.current = initialTeacherCands.length;
              for (const c of initialTeacherCands) {
                await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }

              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await new Promise((r) => setTimeout(r, 150));
              if (cancelled || studentPcRef.current !== pc) return;

              await submitStudentRtcAnswer(batchId, classId, user.uid, {
                studentName: displayName,
                answerSdp: JSON.stringify(pc.localDescription),
                candidates: studentLocalCandidatesRef.current,
                status: "connected",
              });
            } catch {
              if (!cancelled) setStudentConnState("reconnecting");
            }
            return;
          }

          // Trickle subsequent teacher ICE candidates
          if (studentPcRef.current && studentOfferAppliedRef.current) {
            const teacherCands = safeParseArray(peerDoc.teacherCandidatesJson);
            if (teacherCands.length > studentRemoteCountRef.current) {
              const slice = teacherCands.slice(studentRemoteCountRef.current);
              studentRemoteCountRef.current = teacherCands.length;
              for (const c of slice) {
                await studentPcRef.current.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
              }
            }
          }
        },
        () => {}
      );
    })();

    return () => {
      cancelled = true;
      unsub();
      if (studentRejoinTimerRef.current) {
        clearTimeout(studentRejoinTimerRef.current);
        studentRejoinTimerRef.current = null;
      }
      closeStudentPc();
      cleanupRtcPeer(batchId, classId, user.uid);
    };
  }, [allowed, batchId, canManage, classId, classStatus, displayName, retryToken, user]);

  const retryConnection = useCallback(() => {
    setRetryToken((t) => t + 1);
  }, []);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop error on unmount
        }
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      teacherPeersRef.current.forEach((entry) => {
        if (entry.flushTimer) clearTimeout(entry.flushTimer);
        try {
          entry.pc.close();
        } catch {
          // Ignore close error
        }
      });
      teacherPeersRef.current.clear();
      if (recordingUrlRef.current) {
        URL.revokeObjectURL(recordingUrlRef.current);
      }
    };
  }, []);

  return {
    // Teacher
    localStream,
    isBroadcasting,
    isRecording,
    recSeconds,
    micOn,
    camOn,
    isScreenSharing,
    mediaError,
    viewerCount,
    lastRecording,
    startBroadcast,
    stopBroadcast,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    downloadLastRecording,
    clearMediaError: () => setMediaError(""),
    // Student
    remoteStream,
    studentConnState,
    retryConnection,
  };
}
