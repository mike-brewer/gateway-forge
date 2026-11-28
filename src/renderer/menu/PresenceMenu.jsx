import React from "react";
import { useAwarenessStore } from "../stores/useAwarenessStore";
import { useEntitiesStore } from "../stores/useEntitiesStore";

/** Only https:// photo URLs are allowed — prevents file:// / internal-IP loads from collaborators. */
function isSafePhotoUrl(url) {
    try { return new URL(url).protocol === 'https:'; } catch { return false; }
}

const AVATAR_COLORS = ['#4f8ff7', '#e06c75', '#e5c07b', '#56b6c2', '#c678dd', '#98c379', '#d19a66', '#61afef'];

const WORKSPACE_LABELS = {
  editor: 'Editor',
  cartography: 'Cartography',
  canvas: 'Canvas',
  network: 'Network',
  timeline: 'Timeline',
  calendar: 'Calendar',
};

/**
 * Presence menu — shown when the user clicks the avatar group in a layout header.
 * Displays all online users who have the same workspace type open, with their
 * entity name and layout number.
 *
 * `menu.workspace`  — the current workspace type (e.g. 'editor')
 * `menu.excludeUid` — current user's uid (excluded from list)
 */
export const PresenceMenu = ({ menu, onClose, colors }) => {
  const users = useAwarenessStore((s) => s.users);
  const entityById = useEntitiesStore((s) => s.byId);
  const workspace = menu?.workspace;

  const rows = [];
  for (const [uid, data] of Object.entries(users || {})) {
    if (uid === menu?.excludeUid) continue;
    if (!data?.views) continue;
    const matching = data.views.filter((v) => v.workspace === workspace);
    if (matching.length === 0) continue;
    rows.push({ uid, data, views: matching });
  }

  if (rows.length === 0) {
    return (
      <div style={{ padding: '10px 14px', fontSize: '0.82em', color: colors?.text2, whiteSpace: 'nowrap' }}>
        No one else is in {WORKSPACE_LABELS[workspace] || workspace}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 200, maxWidth: 320 }}>
      {/* Header */}
      <div style={{
        padding: '7px 12px 5px',
        fontSize: '0.72em',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        color: colors?.text2,
        borderBottom: `1px solid ${colors?.bg3}`,
      }}>
        {WORKSPACE_LABELS[workspace] || workspace} — Online
      </div>

      {rows.map(({ uid, data, views }) => {
        const colorIdx = uid.charCodeAt(0) % AVATAR_COLORS.length;
        const bg = AVATAR_COLORS[colorIdx];
        const displayName = data.displayName || data.email || uid;
        const initial = displayName[0].toUpperCase();
        const photoURL = data.photoURL;
        const safePhoto = isSafePhotoUrl(photoURL) ? photoURL : null;

        return (
          <div key={uid} style={{
            display: 'flex',
            flexDirection: 'column',
            padding: '8px 12px',
            borderBottom: `1px solid ${colors?.bg2}`,
            gap: 4,
          }}>
            {/* User row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%',
                background: bg, color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.72em', fontWeight: 700,
                flexShrink: 0, overflow: 'hidden',
              }}>
                {safePhoto
                  ? <img src={safePhoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} referrerPolicy="no-referrer" />
                  : initial}
              </div>
              <div style={{ fontSize: '0.85em', fontWeight: 600, color: colors?.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {displayName}
              </div>
            </div>

            {/* Views for this workspace */}
            {views.map((v, i) => {
              const entity = entityById[v.entityId];
              const label = entity && !entity.deleted_at ? entity.name : v.entityId;
              const pane = typeof v.layoutIndex === 'number' ? `Layout ${v.layoutIndex + 1}` : null;
              return (
                <div key={i} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  paddingLeft: 32,
                  fontSize: '0.78em',
                  color: colors?.text2,
                }}>
                  {pane && (
                    <span style={{
                      fontWeight: 700,
                      fontSize: '0.85em',
                      color: colors?.text3 || colors?.text2,
                      background: colors?.bg3,
                      borderRadius: 3,
                      padding: '0 4px',
                      lineHeight: '1.6',
                      flexShrink: 0,
                    }}>
                      {pane}
                    </span>
                  )}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
