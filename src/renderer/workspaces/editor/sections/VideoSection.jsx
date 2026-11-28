import React, { useCallback, useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { Input } from "../../../common/input";

// --------- helpers: parse youtube link -> nocookie embed url ----------
function safeTrim(s) {
  return String(s ?? "").trim();
}

function parseYouTube(input) {
  const raw = safeTrim(input);
  if (!raw) return { ok: false, reason: "empty" };

  // allow pasting just an ID (11 chars) — optional convenience
  const idOnly = raw.match(/^[a-zA-Z0-9_-]{11}$/);
  if (idOnly) {
    return {
      ok: true,
      kind: "video",
      videoId: raw,
      embedUrl: `https://www.youtube-nocookie.com/embed/${raw}`,
    };
  }

  let url;
  try {
    // add protocol if missing
    url = new URL(raw.includes("://") ? raw : `https://${raw}`);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const path = url.pathname || "/";
  const sp = url.searchParams;

  // helpers
  const parseStart = () => {
    // t can be "90", "1m30s", etc. We'll support seconds-only + "XmYs" basic.
    const t = sp.get("t") || sp.get("start");
    if (!t) return null;
    if (/^\d+$/.test(t)) return Number(t);

    // very small parser for 1h2m3s / 2m10s / 45s
    const m = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
    if (!m) return null;
    const h = Number(m[1] || 0);
    const mm = Number(m[2] || 0);
    const s = Number(m[3] || 0);
    const total = h * 3600 + mm * 60 + s;
    return total > 0 ? total : null;
  };

  const start = parseStart();

  // video id cases
  let videoId = null;

  // youtu.be/<id>
  if (host === "youtu.be") {
    const seg = path.split("/").filter(Boolean)[0];
    if (seg) videoId = seg;
  }

  // youtube.com/watch?v=<id>
  if (!videoId && (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com")) {
    if (path.startsWith("/watch")) videoId = sp.get("v");
  }

  // youtube.com/shorts/<id>
  if (!videoId && host.endsWith("youtube.com") && path.startsWith("/shorts/")) {
    const seg = path.split("/").filter(Boolean)[1];
    if (seg) videoId = seg;
  }

  // youtube.com/embed/<id>
  if (!videoId && host.endsWith("youtube.com") && path.startsWith("/embed/")) {
    const seg = path.split("/").filter(Boolean)[1];
    if (seg) videoId = seg;
  }

  // playlist (optional)
  const listId = sp.get("list");

  // Build embed URL (nocookie)
  // If playlist only: https://www.youtube-nocookie.com/embed/videoseries?list=...
  // If video: https://www.youtube-nocookie.com/embed/<id>
  if (videoId && !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    // sometimes extra params get attached; sanitize
    videoId = videoId.slice(0, 11);
  }

  if (videoId) {
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
    if (start != null) embed.searchParams.set("start", String(start));
    return { ok: true, kind: "video", videoId, listId, start, embedUrl: embed.toString() };
  }

  if (listId) {
    const embed = new URL("https://www.youtube-nocookie.com/embed/videoseries");
    embed.searchParams.set("list", listId);
    return { ok: true, kind: "playlist", listId, start, embedUrl: embed.toString() };
  }

  return { ok: false, reason: "not_youtube" };
}

export const VideoSection = ({ section, updateSection, colors }) => {
  const url = section?.url ?? "";
  const parsed = useMemo(() => parseYouTube(url), [url]);

  const onUrlChange = useCallback(
    (next) => {
      const nextUrl = String(next ?? "");
      const p = parseYouTube(nextUrl);

      // Store both raw + derived embedUrl so render is cheap and stable.
      updateSection(section.id, {
        url: nextUrl,
        embedUrl: p.ok ? p.embedUrl : null,
        videoId: p.ok && p.kind === "video" ? p.videoId : null,
        playlistId: p.ok && p.kind === "playlist" ? p.listId : null,
        start: p.ok ? p.start ?? null : null,
        // you can add more later
      });
    },
    [updateSection, section?.id]
  );

  const embedUrl = section?.embedUrl || (parsed.ok ? parsed.embedUrl : null);

  return (
    <Column style={{ gap: 8, padding: 5, background: colors?.bg1, borderRadius: 5 }}>
        {!section?.hideOptions && <Row style={{ gap: 8, alignItems: "center" }}>
            <Row style={{ alignItems: "center", gap: 8, padding: 6, borderRadius: 6, background: colors?.bg2, flex: 1 }}>
            <Input
                value={url}
                placeholder="Paste a YouTube link…"
                onChange={onUrlChange}
                style={{
                flex: 1,
                minWidth: 120,
                }}
            />
            </Row>
        </Row>}

        {!embedUrl ? <Row style={{ opacity: 0.75, padding: 8, color: colors?.text }}>
            <div>Paste a YouTube link to embed a video.</div>
            <GSpacer />
        </Row> : (
            <div style={{ borderRadius: 8, overflow: "hidden", border: `1px solid ${colors?.bg3}` }}>
            <iframe
                title="YouTube video"
                src={embedUrl}
                style={{
                width: "100%",
                aspectRatio: "16 / 9",
                border: 0,
                display: "block",
                background: colors?.bg,
                }}
                // referrer / permissions
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                // sandbox helps, but can break playback in some environments.
                // If you want it, start here:
                // sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            />
            </div>
        )}

        {!!url && !embedUrl && (
            <div style={{ padding: 6, color: colors?.red, opacity: 0.9 }}>
            That doesn’t look like a valid YouTube link.
            </div>
        )}
    </Column>
  );
};
