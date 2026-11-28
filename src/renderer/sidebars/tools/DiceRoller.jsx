import React, { useState, useCallback, useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { Input } from "../../common/input";
import { useStateStore } from "../../stores/useStateStore";
import { useMenuStore } from "../../stores/useMenuStore";

const DICE_TYPES = [4, 6, 8, 10, 12, 20, 100];
const STATIC_ARRAY = Object.freeze([]);

const DICE_COLORS = {
  4: "#e74c3c",
  6: "#e67e22",
  8: "#f1c40f",
  10: "#2ecc71",
  12: "#3498db",
  20: "#9b59b6",
  100: "#e91e63",
};

function rollDie(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

function DiceBadge({ sides, count, colors, onAdd, onRemove }) {
  const bg = DICE_COLORS[sides] || "#888";
  return (
    <Row
      style={{
        alignItems: "center",
        gap: 2,
        background: colors?.bg2,
        borderRadius: 4,
        overflow: 'hidden',
        userSelect: "none",
      }}
    >
      <Icon
        value="subtract"
        size="1em"
        onClick={onRemove}
        color={colors?.red}
        hvColor={colors?.text}
        hvBg={colors?.bg3}
        style={{ cursor: "pointer", padding: '0px 2px', height: 20 }}
        title={`Remove a d${sides}`}
      />
      <div
        style={{
          background: bg,
          color: "#fff",
          padding: "0px 6px",
          fontWeight: "bold",
          minWidth: 40,
          textAlign: "center",
          height: 20
        }}
      >
        {count}d{sides}
      </div>
      <Icon
        value="add"
        size="1em"
        onClick={onAdd}
        color={colors?.green}
        hvColor={colors?.text}
        hvBg={colors?.bg3}
        style={{ cursor: "pointer", padding: '0px 2px', height: 20 }}
        title={`Add a d${sides}`}
      />
    </Row>
  );
}

function ResultBadge({ sides, value, colors }) {
  const bg = DICE_COLORS[sides] || "#888";
  return (
    <div
      style={{
        background: bg,
        color: "#fff",
        borderRadius: 3,
        padding: "2px 6px",
        fontSize: "0.85em",
        fontWeight: "bold",
        minWidth: 28,
        textAlign: "center",
      }}
      title={`d${sides}`}
    >
      {value}
    </div>
  );
}

export const DiceRoller = ({ colors }) => {
  // Dice pool: { [sides]: count }, e.g. { 6: 2, 20: 1 }
  const [pool, setPool] = useState({});
  // Roll results: [{ sides, value }]
  const [results, setResults] = useState([]);
  const [rollHistory, setRollHistory] = useState([]);
  const [showRollHistory, setShowRollHistory] = useState(false);
  // Save/load UI
  const [setName, setSetName] = useState("");

  // Saved sets from state store (persisted)
  const savedDiceSets = useStateStore((s) => s.state?.ui?.savedDiceSets || STATIC_ARRAY);
  const updateUI = useStateStore((s) => s.updateUI);

  const totalDice = useMemo(
    () => Object.values(pool).reduce((a, b) => a + b, 0),
    [pool]
  );

  const total = useMemo(
    () => results.reduce((a, r) => a + r.value, 0),
    [results]
  );

  // --- Pool management ---
  const addDie = useCallback((sides) => {
    setPool((p) => ({ ...p, [sides]: (p[sides] || 0) + 1 }));
  }, []);

  const removeDie = useCallback((sides) => {
    setPool((p) => {
      const next = { ...p };
      if (next[sides] > 1) next[sides]--;
      else delete next[sides];
      return next;
    });
  }, []);

  const clearPool = useCallback(() => {
    setPool({});
    setResults([]);
  }, []);

  const toggleShowRollHistory = useCallback(() => {
    setShowRollHistory((v) => !v);
  }, []);

  // --- Rolling ---
  const roll = useCallback(() => {
    const newResults = [];
    for (const [sides, count] of Object.entries(pool)) {
      for (let i = 0; i < count; i++) {
        newResults.push({ sides: Number(sides), value: rollDie(Number(sides)) });
      }
    }
    // Sort by die type for readability
    newResults.sort((a, b) => a.sides - b.sides);
    setResults(newResults);
    if (newResults.length > 0) {
      const t = newResults.reduce((a, r) => a + r.value, 0);
      const label = Object.entries(pool)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([s, c]) => `${c}d${s}`)
        .join(" + ");
      setRollHistory((h) => [{ label, total: t, results: [...newResults], ts: Date.now() }, ...h].slice(0, 20));
    }
  }, [pool]);

  // --- Save / Load ---
  const saveSet = useCallback(() => {
    const name = setName.trim();
    if (!name || totalDice === 0) return;
    const newSet = { name, pool: { ...pool }, id: Date.now().toString() };
    updateUI({ savedDiceSets: [...savedDiceSets, newSet] });
    setSetName("");
  }, [setName, pool, totalDice, savedDiceSets, updateUI]);

  const loadSet = useCallback((set) => {
    setPool({ ...set.pool });
    setResults([]);
  }, []);

  const deleteSet = useCallback(
    (id) => {
      updateUI({ savedDiceSets: savedDiceSets.filter((s) => s.id !== id) });
    },
    [savedDiceSets, updateUI]
  );

  const openSavedSetsMenu = useCallback((e) => {
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;

    const collection = savedDiceSets.map((s) => {
      const label = Object.entries(s.pool)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([sides, count]) => `${count}d${sides}`)
        .join(" + ");
      return {
        label: `${s.name}  (${label})`,
        icon: 'dice',
        icon2: 'right',
        action: () => {
          loadSet(s);
        },
        action2: (e2) => {
          openMenu('dice-set-options', {
            type: 'custom-menu',
            position: { x: e2.clientX, y: e2.clientY },
            sections: [{
              bottomBorder: false,
              options: [{
                label: 'Delete Set',
                icon: 'delete',
                color: colors?.red,
                action: () => {
                  deleteSet(s.id);
                  closeMenu('dice-set-options');
                  closeMenu('dice-saved-sets');
                },
              }],
            }],
          });
        },
      };
    });

    if (collection.length === 0) {
      collection.push({ label: 'No saved sets', icon: 'info' });
    }

    openMenu('dice-saved-sets', {
      type: 'selection-menu',
      position: { x: e.clientX, y: e.clientY },
      collection,
    });
  }, [savedDiceSets, loadSet, deleteSet, colors]);

  // Pool display (which dice have counts)
  const activePool = useMemo(
    () =>
      DICE_TYPES.filter((d) => pool[d] > 0).map((d) => ({
        sides: d,
        count: pool[d],
      })),
    [pool]
  );

  const poolLabel = useMemo(
    () =>
      activePool
        .sort((a, b) => a.sides - b.sides)
        .map((d) => `${d.count}d${d.sides}`)
        .join(" + ") || "No dice selected",
    [activePool]
  );

  return (
    <Column style={{ overflow: "hidden", fontSize: "0.9em" }}>
        {/* Save set controls */}
        <Row style={{ padding: "5px 8px 2px", gap: 4, alignItems: "center" }}>
            <Input
                value={setName}
                onChange={setSetName}
                placeholder="Set name…"
                style={{
                    flexGrow: 1,
                    fontSize: "0.85em",
                    padding: "2px 5px",
                }}
                blurOnEnter
                onBlur={() => {
                    if (setName.trim() && totalDice > 0) saveSet();
                }}
            />

            <Row style={{borderRadius: 4, overflow: 'hidden'}}> 
                <Icon
                    value="save"
                    size="1.1em"
                    onClick={saveSet}
                    hvColor={colors?.green}
                    bg={colors?.bg2}
                    hvBg={colors?.bg3}
                    title="Save current dice set"
                    style={{ padding: 2 }}
                    fillOnHover={true}
                />
                <Icon
                    value="down"
                    size="1.1em"
                    onClick={openSavedSetsMenu}
                    hvColor={colors?.text}
                    bg={colors?.bg2}
                    hvBg={colors?.bg3}
                    title="Load a saved dice set"
                    style={{ padding: 2 }}
                    fillOnHover={true}
                />
            </Row>
        </Row>
      
      
        {/* Add dice buttons */}
        <Row
            style={{
            padding: "5px 8px",
            gap: 4,
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: 'center'
            }}
        >
            {DICE_TYPES.map((sides) => (
                <Icon
                    key={sides}
                    label={`d${sides}`}
                    style={{
                    borderRadius: 3,
                    padding: "2px 6px",
                    fontSize: "0.9em",
                    border: pool[sides]
                        ? `1px solid ${DICE_COLORS[sides]}`
                        : `1px solid ${colors?.bg3}`,
                    }}
                    bg={pool[sides] ? `${DICE_COLORS[sides]}22` : colors?.bg2}
                    hvBg={colors?.bg3}
                    onClick={() => addDie(sides)}
                    title={`Add a d${sides}`}
                    labelMarginLeft={0}
                />
            ))}

            <GSpacer />
            <Icon
                value="close"
                size="1em"
                onClick={clearPool}
                hvColor={colors?.red}
                title="Clear dice pool"
                style={{ padding: 2 }}
            />
        </Row>

        {/* Active pool */}
        {totalDice > 0 && (
            <Column style={{ padding: "2px 8px", gap: 4 }}>
                <Row style={{ flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                    {activePool.map((d) => (
                        <DiceBadge
                            key={d.sides}
                            sides={d.sides}
                            count={d.count}
                            colors={colors}
                            onAdd={() => addDie(d.sides)}
                            onRemove={() => removeDie(d.sides)}
                        />
                    ))}
                    
                </Row>
            </Column>
        )}

        {/* Roll button */}
        <Row style={{ padding: "4px 8px", gap: 6, alignItems: "center" }}>
            <div
            style={{
                color: colors?.text_dark,
                fontSize: "0.85em",
                flexGrow: 1,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
            }}
            >
            {poolLabel}
            </div>
            <Icon
                label="Roll"
                style={{
                    borderRadius: 4,
                    padding: "2px 10px",
                    fontWeight: "bold",
                }}
                bg={totalDice > 0 ? colors?.blue : colors?.bg2}
                hvBg={totalDice > 0 ? colors?.blue_hover || colors?.blue : colors?.bg3}
                color={totalDice > 0 ? "#fff" : colors?.text_dark}
                onClick={totalDice > 0 ? roll : undefined}
                title="Roll all dice"
                labelMarginLeft={0}
            />
            <Icon value='history'
                bg={colors?.bg2}
                hvBg={colors?.bg3}
                fillOnHover={true}
                selected={showRollHistory}
                onClick={toggleShowRollHistory}
                size='1.1em'
                style={{padding: 2, borderRadius: 4}}
            />
        </Row>

        {/* Results */}
        {results.length > 0 && (
            <Column
            style={{
                padding: "4px 8px 6px",
                gap: 4,
                background: colors?.bg2,
                margin: "0 4px 4px",
                borderRadius: 4,
            }}
            >
            <Row style={{ alignItems: "center" }}>
                <b style={{ color: colors?.text, fontSize: "1em" }}>
                Total: {total}
                </b>
                <GSpacer />
                <div style={{ color: colors?.text_dark, fontSize: "0.8em" }}>
                {poolLabel}
                </div>
            </Row>
            <Row style={{ flexWrap: "wrap", gap: 3 }}>
                {results.map((r, i) => (
                <ResultBadge
                    key={i}
                    sides={r.sides}
                    value={r.value}
                    colors={colors}
                />
                ))}
            </Row>
            </Column>
        )}

      

        {/* Roll history */}
        {showRollHistory && rollHistory.length > 0 && (
            <Column
            style={{
                padding: "0 8px 4px",
                gap: 1,
                maxHeight: 100,
                overflowY: "auto",
            }}
            >
            <Row style={{ alignItems: "center", padding: "2px 0" }}>
                <div
                style={{
                    color: colors?.text_dark,
                    fontSize: "0.75em",
                    fontWeight: "bold",
                }}
                >
                History
                </div>
                <GSpacer />
                <Icon
                value="close"
                size="0.85em"
                onClick={() => setRollHistory([])}
                hvColor={colors?.red}
                title="Clear history"
                style={{ padding: 1 }}
                />
            </Row>
            {rollHistory.map((h, i) => (
                <Row
                key={h.ts}
                style={{
                    alignItems: "center",
                    gap: 4,
                    padding: "1px 4px",
                    borderRadius: 3,
                    fontSize: "0.8em",
                    opacity: i === 0 ? 1 : 0.7,
                    background: i === 0 ? colors?.bg2 : "transparent",
                }}
                >
                <div style={{ color: colors?.text_dark, flexShrink: 0 }}>
                    {h.label}
                </div>
                <GSpacer />
                <b style={{ color: colors?.text }}>= {h.total}</b>
                </Row>
            ))}
            </Column>
        )}
    </Column>
  );
};