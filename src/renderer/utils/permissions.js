// Renderer-side permission cache, kept in sync with main process via IPC events.
// Stores call canEditProject() before write operations — this is a fast local check
// that avoids unnecessary IPC round-trips for read-only members.
// The main process IPC guard is still the authoritative enforcement layer.

const _permTag = '[Permissions]';

let _canEdit = true;
let _canStoreLocally = true;
/** Only owners/admins (or when project setting allows all members) can remove files from cloud. */
let _canDeleteCloudFiles = true;

export function setPermissions({ canEdit, canStoreLocally, canDeleteCloudFiles }) {
  const prev = { canEdit: _canEdit, canStoreLocally: _canStoreLocally, canDeleteCloudFiles: _canDeleteCloudFiles };
  _canEdit = !!canEdit;
  _canStoreLocally = !!canStoreLocally;
  _canDeleteCloudFiles = canDeleteCloudFiles !== undefined ? !!canDeleteCloudFiles : _canDeleteCloudFiles;
  console.log(_permTag, 'setPermissions()', { prev, next: { canEdit: _canEdit, canStoreLocally: _canStoreLocally, canDeleteCloudFiles: _canDeleteCloudFiles } });
}

export function canEditProject() {
  if (!_canEdit) {
    console.warn(_permTag, 'canEditProject() → FALSE — edits blocked on renderer side');
  }
  return _canEdit;
}

export function canStoreLocallyProject() {
  return _canStoreLocally;
}

export function canDeleteCloudFilesProject() {
  return _canDeleteCloudFiles;
}

export function resetPermissions() {
  console.log(_permTag, 'resetPermissions() — restoring to open defaults (local/unhosted project)');
  _canEdit = true;
  _canStoreLocally = true;
  _canDeleteCloudFiles = true;
}
