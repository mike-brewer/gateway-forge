import { useState, useMemo } from 'react';
import { Column, Icon, Row } from '../../../common/dom';

function formatContext(ctx) {
    if (!ctx) return '';
    if (ctx >= 1_000_000) return (ctx / 1_000_000).toFixed(1) + 'M ctx';
    if (ctx >= 1_000) return Math.round(ctx / 1_000) + 'K ctx';
    return ctx + ' ctx';
}

function formatPrice(price) {
    if (price == null) return '';
    const n = parseFloat(price);
    if (isNaN(n)) return '';
    if (n === 0) return 'free';
    const perM = n * 1_000_000;
    return '$' + (perM < 1 ? perM.toFixed(2) : perM.toFixed(0)) + '/M';
}

function getProvider(model) {
    const slash = model.id?.indexOf('/');
    return slash > -1 ? model.id.slice(0, slash) : (model.owned_by ?? '');
}

function supportsJsonOutput(model) {
    const params = model.supported_parameters ?? [];
    if (Array.isArray(params) && params.includes('response_format')) return true;
    const out = model.architecture?.output_modalities ?? [];
    if (Array.isArray(out) && out.some((m) => m.toLowerCase().includes('json'))) return true;
    return false;
}

const SORT_OPTIONS = [
    { id: 'default',    label: 'Default'  },
    { id: 'name',       label: 'Name'     },
    { id: 'context',    label: 'Context'  },
    { id: 'price_asc',  label: 'Price (lo-hi)' },
    { id: 'price_desc', label: 'Price (hi-lo)' },
];

const FILTERS = [
    { id: 'json_out', label: 'JSON / Structured', test: supportsJsonOutput },
];

const Pill = ({ label, active, colors, onClick }) => (
    <div
        onClick={onClick}
        style={{
            padding: '2px 8px',
            borderRadius: 3,
            fontSize: '0.8em',
            cursor: 'pointer',
            background: active ? (colors?.teal + '33') : colors?.bg,
            color: active ? colors?.teal : colors?.text_dark,
            border: '1px solid ' + (active ? (colors?.teal + '66') : colors?.bg3),
            userSelect: 'none',
            flexShrink: 0,
        }}
    >
        {label}
    </div>
);

export const ModelPicker = ({ hideTopSection, colors, models, activeModelId, modelsLoading, onSelect, defaultOpen = false }) => {
    const [search, setSearch]               = useState('');
    const [hoverId, setHoverId]             = useState(null);
    const [activeFilters, setActiveFilters] = useState(new Set());
    const [sortId, setSortId]               = useState('default');
    const [listOpen, setListOpen]           = useState(defaultOpen);

    const toggleFilter = (id) => {
        setActiveFilters((prev) => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const cycleSort = () => {
        const idx = SORT_OPTIONS.findIndex((s) => s.id === sortId);
        setSortId(SORT_OPTIONS[(idx + 1) % SORT_OPTIONS.length].id);
    };

    const handleSelect = (id) => {
        onSelect(id);
        setListOpen(false);
        setSearch('');
    };

    const currentSortLabel = SORT_OPTIONS.find((s) => s.id === sortId)?.label ?? 'Default';

    const processed = useMemo(() => {
        const q = search.trim().toLowerCase();

        let result = models.filter((m) => {
            if (q && !(
                m.id?.toLowerCase().includes(q) ||
                m.name?.toLowerCase().includes(q) ||
                getProvider(m).toLowerCase().includes(q)
            )) return false;
            for (const fid of activeFilters) {
                const f = FILTERS.find((x) => x.id === fid);
                if (f && !f.test(m)) return false;
            }
            return true;
        });

        if (sortId === 'name') {
            result = [...result].sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id));
        } else if (sortId === 'context') {
            result = [...result].sort((a, b) => (b.context_length ?? 0) - (a.context_length ?? 0));
        } else if (sortId === 'price_asc') {
            result = [...result].sort((a, b) => parseFloat(a.pricing?.prompt ?? 9999) - parseFloat(b.pricing?.prompt ?? 9999));
        } else if (sortId === 'price_desc') {
            result = [...result].sort((a, b) => parseFloat(b.pricing?.prompt ?? 0) - parseFloat(a.pricing?.prompt ?? 0));
        }

        // Always pin the active model first regardless of sort
        if (activeModelId) {
            const activeIdx = result.findIndex((m) => m.id === activeModelId);
            if (activeIdx > 0) {
                const [active] = result.splice(activeIdx, 1);
                result.unshift(active);
            }
        }

        return result;
    }, [models, search, activeFilters, sortId, activeModelId]);

    const activeModel = models.find((m) => m.id === activeModelId);
    // label to show even before full model list loads
    const activeLabel = activeModel ? (activeModel.name ?? activeModel.id) : activeModelId ?? null;

    return (
        <Column style={{ gap: 2 }}>
            {/* Active model card — always visible */}
            {!hideTopSection && <Column style={{ margin: '0 10px', borderRadius: 5, overflow: 'hidden', background: activeLabel ? (colors?.teal + '18') : colors?.bg2, border: '1px solid ' + (activeLabel ? (colors?.teal + '55') : colors?.bg3) }}>
                <Row
                    style={{ padding: '7px 10px', alignItems: 'center', gap: 8, cursor: !defaultOpen ? 'pointer' : 'default', userSelect: 'none' }}
                    onClick={() => !defaultOpen && setListOpen((v) => !v)}
                >
                    <Icon value='ai' size='1em' color={activeLabel ? colors?.teal : colors?.text_dark} />
                    <div style={{ flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.9em', fontWeight: activeLabel ? 700 : 400, color: activeLabel ? colors?.teal : colors?.text_dark }}>
                        {activeLabel ?? 'No model selected'}
                    </div>
                    {!defaultOpen && (modelsLoading
                        ? <Icon value='loader_60' size='0.85em' color={colors?.text_dark} style={{ flexShrink: 0 }} />
                        : <Icon value='down' size='0.85em' color={listOpen ? colors?.teal : colors?.text_dark} style={{ flexShrink: 0, transform: listOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
                    )}
                </Row>
                {activeModel && (
                    <Row style={{ padding: '2px 10px 7px', gap: 8, flexWrap: 'wrap', borderTop: '1px solid ' + colors?.teal + '33' }}>
                        <span style={{ fontSize: '0.78em', color: colors?.teal + 'aa' }}>{getProvider(activeModel)}</span>
                        {activeModel.context_length && (
                            <span style={{ fontSize: '0.78em', color: colors?.teal + 'aa' }}>{formatContext(activeModel.context_length)}</span>
                        )}
                        {activeModel.pricing?.prompt != null && (
                            <span style={{ fontSize: '0.78em', color: colors?.teal + 'aa' }}>
                                {'in: ' + formatPrice(activeModel.pricing.prompt) + ' \u00b7 out: ' + formatPrice(activeModel.pricing.completion)}
                            </span>
                        )}
                    </Row>
                )}
            </Column>}

            {listOpen && (
                <>
                    <Row style={{ margin: '5px 10px', alignItems: 'center', background: hideTopSection ? colors?.bg2 : colors?.bg1, borderRadius: 5, padding: '5px 10px', gap: 6 }}>
                        <Icon value='search' size='0.9em' color={colors?.teal} />
                        <input
                            autoFocus
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={'Search ' + models.length + ' models...'}
                            style={{ background: 'transparent', border: 'none', outline: 'none', color: colors?.text, fontSize: '0.9em', flexGrow: 1 }}
                        />
                        {search && (
                            <Icon value='close' size='0.8em' color={colors?.text_dark} hvColor={colors?.red} fillOnHover onClick={() => setSearch('')} />
                        )}
                    </Row>

                    <Row style={{ margin: '0 10px', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                        {FILTERS.map((f) => (
                            <Pill
                                key={f.id}
                                label={f.label}
                                active={activeFilters.has(f.id)}
                                colors={colors}
                                onClick={() => toggleFilter(f.id)}
                            />
                        ))}
                        <div style={{ flexGrow: 1 }} />
                        <Pill
                            label={'Sort: ' + currentSortLabel}
                            active={sortId !== 'default'}
                            colors={colors}
                            onClick={cycleSort}
                        />
                    </Row>
                </>
            )}

            {listOpen && <Column style={{ margin: '5px 10px', borderRadius: 5, overflow: 'hidden', background: hideTopSection ? colors?.bg2 : colors?.bg1, maxHeight: 260, overflowY: 'auto', scrollbarWidth: 'thin' }}>
                {processed.slice(0, 150).map((model, i) => {
                    const isActive = model.id === activeModelId;
                    const isHover  = hoverId === model.id;
                    return (
                        <Row
                            key={model.id}
                            style={{
                                padding: '5px 10px',
                                paddingLeft: isActive ? 7 : 10,
                                alignItems: 'center',
                                gap: 8,
                                cursor: 'pointer',
                                background: isActive ? (colors?.teal + '28') : isHover ? colors?.bg3 : 'transparent',
                                borderTop: i > 0 ? ('1px solid ' + colors?.bg) : 'none',
                                borderLeft: isActive ? ('3px solid ' + colors?.teal) : '3px solid transparent',
                            }}
                            onMouseEnter={() => setHoverId(model.id)}
                            onMouseLeave={() => setHoverId(null)}
                            onClick={() => handleSelect(model.id)}
                        >
                            <Column style={{ flexGrow: 1, gap: 1, minWidth: 0 }}>
                                <div style={{
                                    fontSize: '0.9em',
                                    color: isActive ? colors?.teal : colors?.text,
                                    fontWeight: isActive ? 700 : 400,
                                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                }}>
                                    {model.name ?? model.id}
                                </div>
                                <Row style={{ gap: 5, alignItems: 'center' }}>
                                    <span style={{ fontSize: '0.78em', color: isActive ? colors?.teal + 'aa' : colors?.text_dark }}>{getProvider(model)}</span>
                                    {supportsJsonOutput(model) && (
                                        <span style={{
                                            fontSize: '0.7em',
                                            color: colors?.teal,
                                            background: colors?.teal + '22',
                                            border: '1px solid ' + colors?.teal + '44',
                                            borderRadius: 2,
                                            padding: '0px 4px',
                                            lineHeight: '1.5',
                                        }}>JSON</span>
                                    )}
                                </Row>
                            </Column>
                            <Column style={{ alignItems: 'flex-end', gap: 1, flexShrink: 0 }}>
                                {model.context_length && (
                                    <div style={{ fontSize: '0.75em', color: isActive ? colors?.teal + 'aa' : colors?.text_dark }}>{formatContext(model.context_length)}</div>
                                )}
                                {model.pricing?.prompt != null && (
                                    <div style={{ fontSize: '0.75em', color: isActive ? colors?.teal + 'aa' : colors?.text_dark }}>{formatPrice(model.pricing.prompt)}</div>
                                )}
                            </Column>
                            {isActive && <Icon value='check' size='0.85em' color={colors?.teal} />}
                        </Row>
                    );
                })}
                {processed.length === 0 && (
                    <div style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '8px 10px', fontStyle: 'italic' }}>
                        No models match the current filters.
                    </div>
                )}
                {processed.length > 150 && (
                    <div style={{ fontSize: '0.8em', color: colors?.text_dark, padding: '5px 10px', fontStyle: 'italic', borderTop: '1px solid ' + colors?.bg }}>
                        {'Showing first 150 of ' + processed.length + ' \u2014 refine your search to see more.'}
                    </div>
                )}
            </Column>}
        </Column>
    );
};
