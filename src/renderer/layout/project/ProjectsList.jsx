import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useConfigStore } from "../../stores/useConfigStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { StaggerColumnItem } from "../../common/animate";

function ProjectsList({ config, colors }) {
  const updateConfig = useConfigStore((s) => s.update);

  const onSelect = useCallback(() => {
    window.api.config
      .selectDirectory()
      .then((dir) => {
        updateConfig({ projectDir: dir });
      })
      .catch((err) => {
        console.error("Error selecting project directory:", err);
      });
  }, [updateConfig]);

  return (
    <Column style={{ flexGrow: 1, overflow: "hidden" }}>
      <Row
        style={{
          height: 44,
          flexShrink: 0,
          alignItems: "center",
          gap: 10,
          padding: "0 14px",
          background: colors?.bg1,
          borderBottom: `1px solid ${colors?.bg3}`,
        }}
      >
        <GSpacer />
        {config?.projectDir && (
          <>
            <span
              style={{
                fontSize: "0.75em",
                color: colors?.text_dark,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              Project Dir
            </span>
            <Row
              style={{
                alignItems: "center",
                borderRadius: 5,
                overflow: "hidden",
                background: colors?.bg2,
                border: `1px solid ${colors?.bg3}`,
                maxWidth: 320,
              }}
            >
              <div
                style={{
                  padding: "3px 10px",
                  fontSize: "0.85em",
                  color: colors?.text_dark,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {config?.projectDir}
              </div>
              <Icon
                value="folder"
                bg={colors?.bg2}
                hvBg={colors?.bg3}
                title="Change Project Directory"
                style={{ padding: "4px 6px", borderLeft: `1px solid ${colors?.bg3}` }}
                size="1em"
                onClick={onSelect}
                fillOnHover={true}
              />
            </Row>
          </>
        )}
      </Row>

      {!config?.projectDir && <NoProjectDirectory colors={colors} onSelect={onSelect} />}
      {config?.projectDir && <MyProjects colors={colors} updateConfig={updateConfig} />}
    </Column>
  );
}

const PROJECT_NAME_REGEX = /^[a-zA-Z0-9 _\-.]+$/;

const CreateProjectModal = ({ colors, onSubmit, onCancel }) => {
  const [name, setName] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [nameError, setNameError] = useState("");
  const nameRef = useRef(null);

  const handleNameChange = useCallback((e) => {
    const el = e.target;
    const raw = el.value;
    const selStart = el.selectionStart;
    const selEnd = el.selectionEnd;

    const sanitized = raw.replace(/[^\w\s\-.]/g, "");
    const removed = raw.length - sanitized.length;

    setName(sanitized);
    setNameError("");

    requestAnimationFrame(() => {
      if (nameRef.current) {
        const pos = Math.max(0, selStart - removed);
        nameRef.current.setSelectionRange(pos, Math.max(0, selEnd - removed));
      }
    });
  }, []);

  const handleSubmit = useCallback(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Project name cannot be blank.");
      return;
    }
    if (!PROJECT_NAME_REGEX.test(trimmed)) {
      setNameError("Project name contains unsupported characters.");
      return;
    }
    onSubmit({
      name: trimmed,
      author: author.trim() || undefined,
      description: description.trim() || undefined,
    });
  }, [name, author, description, onSubmit]);

  const overlayStyle = {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "rgba(0,0,0,0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
  const panelStyle = {
    background: colors?.bg3,
    border: `1px solid ${colors?.border}`,
    borderRadius: 10,
    padding: "28px 32px",
    minWidth: 380,
    maxWidth: 480,
    display: "flex",
    flexDirection: "column",
    gap: 16,
    boxShadow: "0 8px 40px rgba(0,0,0,0.5)",
  };
  const labelStyle = {
    fontSize: "0.8em",
    color: colors?.text_dark,
    marginBottom: 2,
    fontWeight: 600,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  };
  const inputStyle = {
    padding: "6px 12px",
    width: "100%",
    borderRadius: 6,
    border: `1px solid ${colors?.border}`,
    background: colors?.bg2,
    color: colors?.text,
    fontSize: "0.95em",
    outline: "none",
    boxSizing: "border-box",
    fontFamily: "inherit",
  };
  const errorStyle = { fontSize: "0.78em", color: colors?.red || "#e05c5c", marginTop: 3 };
  const btnRowStyle = { display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 6 };
  const btnBase = {
    padding: "6px 18px",
    borderRadius: 6,
    border: "none",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: "0.92em",
  };

  return (
    <div style={overlayStyle} onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div style={panelStyle}>
        <b style={{ fontSize: "1.1em", color: colors?.text }}>New Project</b>

        <div>
          <div style={labelStyle}>Project Name *</div>
          <input
            ref={nameRef}
            value={name}
            onChange={handleNameChange}
            placeholder="My Project"
            style={inputStyle}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
            autoFocus
            spellCheck={false}
          />
          {nameError && <div style={errorStyle}>{nameError}</div>}
        </div>

        <div>
          <div style={labelStyle}>Author</div>
          <input
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Your name (optional)"
            style={inputStyle}
          />
        </div>

        <div>
          <div style={labelStyle}>Description</div>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description (optional)"
            style={inputStyle}
          />
        </div>

        <div style={btnRowStyle}>
          <button style={{ ...btnBase, background: colors?.bg2, color: colors?.text }} onClick={onCancel}>
            Cancel
          </button>
          <button
            style={{
              ...btnBase,
              background: colors?.green || "#4caf50",
              color: "#fff",
              opacity: name.trim() ? 1 : 0.5,
            }}
            onClick={handleSubmit}
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
};

const MyProjects = ({ colors, updateConfig }) => {
  const [collection, setCollection] = useState([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const notify = useNotificationStore((s) => s.notify);

  const refreshLocalProjects = useCallback(() => {
    return window.api.project
      .all()
      .then((res) => {
        setCollection(Array.isArray(res) ? res : []);
      })
      .catch((err) => {
        console.error("Error loading local projects:", err);
        setCollection([]);
      });
  }, []);

  useEffect(() => {
    refreshLocalProjects();
  }, [refreshLocalProjects]);

  const createNewProject = useCallback(
    ({ name, author, description }) => {
      setShowCreateModal(false);
      window.api.project
        .create({ name, author, description })
        .then((proj) => {
          notify({ type: "success", message: `Created project: ${name}` });
          updateConfig({ lastOpenedProjectPath: proj.path });
        })
        .catch((err) => {
          console.error("Error creating new project:", err);
          notify({ type: "error", message: "Failed to create project" });
        });
    },
    [notify, updateConfig],
  );

  const sortedProjects = useMemo(() => {
    return [...collection].sort((a, b) => {
      const aTime = new Date(a?.updatedAt || a?.createdAt || 0).getTime();
      const bTime = new Date(b?.updatedAt || b?.createdAt || 0).getTime();
      return bTime - aTime;
    });
  }, [collection]);

  return (
    <Column style={{ overflow: "hidden", flexGrow: 1 }}>
      {showCreateModal && (
        <CreateProjectModal
          colors={colors}
          onSubmit={createNewProject}
          onCancel={() => setShowCreateModal(false)}
        />
      )}

      <Row
        style={{
          height: 40,
          flexShrink: 0,
          alignItems: "center",
          background: colors?.bg2,
          padding: "0 14px",
          borderBottom: `1px solid ${colors?.bg3}`,
        }}
      >
        <Icon value="home" selected={true} fillOnHover={true} size="1.1em" />
        <b style={{ marginLeft: 8, color: colors?.text, fontSize: "1em" }}>My Projects</b>
        <GSpacer />
        <Icon
          label="New Project"
          flip={true}
          value="add"
          bg={colors?.bg3}
          hvBg={colors?.bg}
          onClick={() => setShowCreateModal(true)}
          size="1em"
          style={{ borderRadius: 5, padding: "3px 8px", gap: 4, fontSize: "0.85em" }}
          hvColor={colors?.green}
        />
      </Row>

      <Column style={{ overflowY: "auto", flexGrow: 1, gap: 2, padding: "2px 2px 20px 2px" }}>
        {sortedProjects.map((proj, i) => (
          <StaggerColumnItem
            key={proj?.path || proj?.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 22, delay: i * 0.04 }}
          >
            <MyProjectItem
              project={proj}
              colors={colors}
              updateConfig={updateConfig}
              refresh={refreshLocalProjects}
            />
          </StaggerColumnItem>
        ))}

        {sortedProjects.length === 0 && (
          <Column style={{ alignItems: "center", justifyContent: "center", padding: "36px 10px", gap: 10 }}>
            <Icon value="folder" size="1.5em" color={colors?.text_dark} />
            <div style={{ fontSize: "0.85em", color: colors?.text_dark }}>No local projects found.</div>
            <Icon
              label="Create Project"
              flip={true}
              value="add"
              bg={colors?.bg3}
              hvBg={colors?.bg}
              onClick={() => setShowCreateModal(true)}
              size="1em"
              style={{ borderRadius: 5, padding: "4px 10px", gap: 4, fontSize: "0.8em" }}
              hvColor={colors?.green}
            />
          </Column>
        )}
      </Column>
    </Column>
  );
};

const MyProjectItem = ({ project, colors, updateConfig, refresh }) => {
  const [hover, setHover] = useState(false);
  const notify = useNotificationStore((s) => s.notify);
  const openMenu = useMenuStore((s) => s.openRoot);
  const closeMenu = useMenuStore((s) => s.closeGroup);
  const createdAt = project?.createdAt ? new Date(project.createdAt).toLocaleString() : null;

  const deleteLocal = useCallback(
    (e) => {
      closeMenu("custom-menu");
      openMenu("confirmation-menu", {
        type: "confirmation-menu",
        position: { x: e.clientX, y: e.clientY },
        label: "Really delete?",
        message: "This will permanently delete the local project folder.",
        onConfirm: () => {
          window.api.project
            .delete(project.path)
            .then(() => {
              notify({ type: "success", message: `Deleted local project "${project.name}"` });
              closeMenu("custom-menu");
              refresh();
            })
            .catch((err) => {
              console.error("Error deleting local project:", err);
              notify({ type: "error", message: "Failed to delete local project" });
              closeMenu("custom-menu");
              refresh();
            });
        },
      });
    },
    [project, notify, openMenu, closeMenu, refresh],
  );

  const openOptions = useCallback(
    (e) => {
      e.stopPropagation();
      openMenu("custom-menu", {
        type: "custom-menu",
        position: { x: e.clientX, y: e.clientY },
        sections: [{ options: [{ label: "Delete Local", icon: "delete", color: colors?.red, action: () => deleteLocal(e) }] }],
      });
    },
    [openMenu, colors?.red, deleteLocal],
  );

  return (
    <Row
      style={{
        gap: 10,
        alignItems: "center",
        background: hover ? colors?.bg2 : colors?.bg1,
        padding: "8px 16px",
        transition: "background 0.15s",
        cursor: "pointer",
        borderLeft: `3px solid ${colors?.text_dark || "transparent"}`,
        minHeight: 56,
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={() => updateConfig({ lastOpenedProjectPath: project?.path })}
    >
      <Icon value="folder" color={colors?.text_dark} size="1.4em" style={{ flexShrink: 0, opacity: 0.85 }} />

      <Column style={{ gap: 2, minWidth: 0, flexGrow: 1 }}>
        <span
          style={{
            fontWeight: 700,
            fontSize: "0.98em",
            color: colors?.text,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {project?.name}
        </span>
        <span
          style={{
            fontSize: "0.72em",
            color: colors?.text_dark,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {project?.id || project?.path}
        </span>
      </Column>

      {hover && createdAt && (
        <span style={{ fontSize: "0.72em", color: colors?.text_dark, whiteSpace: "nowrap", flexShrink: 0 }}>
          {createdAt}
        </span>
      )}

      <Icon
        value="options"
        size="1.1em"
        style={{ flexShrink: 0, opacity: hover ? 1 : 0.3, transition: "opacity 0.15s" }}
        onClick={openOptions}
      />
    </Row>
  );
};

const NoProjectDirectory = ({ colors, onSelect }) => {
  return (
    <Column style={{ justifyContent: "center", alignItems: "center", flexGrow: 1, gap: 10 }}>
      <GSpacer />
      <Icon
        value="folder"
        label={"Select A Project Directory"}
        bg={colors?.bg1}
        hvBg={colors?.blue}
        border={`1px solid ${colors?.blue}`}
        style={{ borderRadius: 5, padding: "5px 10px", gap: 5 }}
        hvColor={colors?.bg}
        size="2em"
        fillOnHover={true}
        onClick={onSelect}
      />
      <GSpacer />
      <GSpacer />
      <GSpacer />
    </Column>
  );
};

export default ProjectsList;
