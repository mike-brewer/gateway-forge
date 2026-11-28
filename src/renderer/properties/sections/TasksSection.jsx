import { memo, useCallback, useMemo } from "react";
import { SectionWrapper } from "./SectionWrapper";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { ID } from "../../utils/helpers";
import { Input } from "../../common/input";
import { useMenuStore } from "../../stores/useMenuStore";



export const TasksSection = memo(function TasksSection({ section, colors, deleteSection, updateSection, onReorder }) {

    const items = useMemo(() => section?.items || [], [section?.items]);
    const completedCount = useMemo(() => items.filter(item => item?.completed).length, [items]);
    const showCompleted = !!section?.showCompleted;

    const addTask = useCallback(() => {
        const newTask = {
            id: `task-${ID()}`,
            content: '',
            completed: false,
            priority: null,
        };

        const nextItems = [...(section?.items || []), newTask];
        updateSection(section?.id, { items: nextItems });
    }, [section?.id, section?.items, updateSection]);

    const updateTask = useCallback((taskId, patch) => {
        const nextItems = (section?.items || []).map(item => item?.id === taskId ? { ...item, ...patch } : item);
        updateSection(section?.id, { items: nextItems });
    }, [section?.id, section?.items, updateSection]);

    const deleteTask = useCallback((taskId) => {
        const nextItems = (section?.items || []).filter(item => item?.id !== taskId);
        updateSection(section?.id, { items: nextItems });
    }, [section?.id, section?.items, updateSection]);

    const moveTask = useCallback((taskId, direction) => {
        const nextItems = [...(section?.items || [])];
        const index = nextItems.findIndex(item => item?.id === taskId);
        if (index === -1) return;

        if (direction === 'up' && index > 0) {
            [nextItems[index - 1], nextItems[index]] = [nextItems[index], nextItems[index - 1]];
        } else if (direction === 'down' && index < nextItems.length - 1) {
            [nextItems[index], nextItems[index + 1]] = [nextItems[index + 1], nextItems[index]];
        }

        updateSection(section?.id, { items: nextItems });
    }, [section?.id, section?.items, updateSection]);

    const toggleShowCompleted = useCallback(() => {
        updateSection(section?.id, { showCompleted: !section?.showCompleted });
    }, [section?.id, section?.showCompleted, updateSection]);

    const openOptions = useCallback((e, task, isFirst, isLast) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        const priorityOptions = [
            { label: 'High Priority', icon: 'priority_1', action: () => { updateTask(task?.id, { priority: 'high' }); closeMenu('custom-menu'); } },
            { label: 'Normal Priority', icon: 'priority_2', action: () => { updateTask(task?.id, { priority: 'normal' }); closeMenu('custom-menu'); } },
            { label: 'Low Priority', icon: 'priority_3', action: () => { updateTask(task?.id, { priority: 'low' }); closeMenu('custom-menu'); } },
        ];

        const moveOptions = [
            ...(!isFirst ? [{ label: 'Move Up', icon: 'up', action: () => { moveTask(task?.id, 'up'); closeMenu('custom-menu'); } }] : []),
            ...(!isLast ? [{ label: 'Move Down', icon: 'down', action: () => { moveTask(task?.id, 'down'); closeMenu('custom-menu'); } }] : []),
        ];

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            sections: [
                { bottomBorder: true, options: priorityOptions },
                ...(moveOptions.length > 0 ? [{ bottomBorder: true, options: moveOptions }] : []),
                { options: [
                    {
                        label: 'Delete Task',
                        icon: 'delete',
                        action: () => {
                            deleteTask(task?.id);
                            closeMenu('custom-menu');
                        },
                        color: colors?.red,
                    }
                ]}
            ]
        });
    }, [colors?.red, deleteTask, moveTask, updateTask]);


    const visibleItems = useMemo(() => {
        if (section?.showCompleted) return items;
        return items.filter(item => !item?.completed);
    }, [items, section?.showCompleted]);


    return <SectionWrapper
        section={section}
        colors={colors}
        deleteSection={deleteSection}
        updateSection={updateSection}
        onReorder={onReorder}
        options={<>
            <Row
                style={{
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 6px',
                    marginRight: 3,
                    borderRadius: 3,
                    background: showCompleted ? colors?.bg3 : colors?.bg2,
                    cursor: 'pointer',
                }}
                onClick={toggleShowCompleted}
                title={showCompleted ? 'Hide completed tasks' : 'Show completed tasks'}>
                <Icon
                    value={showCompleted ? 'toggle_on' : 'toggle_off'}
                    size='1.05em'
                    selected={showCompleted}
                    color={showCompleted ? colors?.green : colors?.text_dark}
                    hvColor={colors?.green}
                />
                <div style={{ color: completedCount > 0 ? colors?.green : colors?.text_dark, fontSize: '0.8em' }}>{`(${completedCount})`}</div>
            </Row>
            <Icon value='add' onClick={addTask} size='1.1em' />
        </>}>
        <Column style={{ margin: 10, padding: 0, borderRadius: 5, overflow: 'hidden', gap: 2, fontSize: '0.9em' }}>
            {visibleItems.map((task, index) => {
                const allIndex = items.findIndex(item => item?.id === task?.id);
                const isFirst = allIndex === 0;
                const isLast = allIndex === items.length - 1;
                return <TaskItem
                    key={task?.id || `task-${index}`}
                    task={task}
                    colors={colors}
                    updateTask={updateTask}
                    openOptions={openOptions}
                    isFirst={isFirst}
                    isLast={isLast}
                />;
            })}
        </Column>
    </SectionWrapper>
});



const TaskItem = memo(function TaskItem({ task, colors, updateTask, openOptions, isFirst, isLast }) {

    const toggleCompleted = useCallback(() => {
        updateTask(task?.id, { completed: !task?.completed });
    }, [task?.completed, task?.id, updateTask]);

    const priorityColor = useMemo(() => {
        if (task?.priority === 'high') return colors?.red;
        if (task?.priority === 'low') return colors?.blue;
        if (task?.priority === 'normal') return colors?.yellow;
        return colors?.text_dark;
    }, [colors?.blue, colors?.red, colors?.yellow, colors?.text_dark, task?.priority]);

    const priorityIcon = useMemo(() => {
        if (task?.priority === 'high') return 'priority_1';
        if (task?.priority === 'normal') return 'priority_2';
        if (task?.priority === 'low') return 'priority_3';
        return null;
    }, [task?.priority]);

    return <Row style={{ overflow: 'hidden', background: colors?.bg2, alignItems: 'center', fontSize: '0.9em' }}>
        <div style={{ width: 5, height: '100%', background: task?.completed ? colors?.green : priorityColor, flexShrink: 0 }} />

        <Icon
            value={task?.completed ? 'checked' : 'box'}
            size='1.15em'
            style={{ padding: 5 }}
            fillOnHover={true}
            hvBg={colors?.bg3}
            selected={task?.completed}
            hvColor={colors?.green}
            onClick={toggleCompleted}
        />

        <Input
            value={task?.content || ''}
            placeholder='New Task'
            onBlur={(content) => updateTask(task?.id, { content })}
            style={{ border: 'none', background: 'inherit', flexGrow: 1, color: task?.completed ? colors?.text_dark : colors?.text }}
        />

        <GSpacer />

        {priorityIcon && <Icon value={priorityIcon} size='1em' style={{ padding: 5 }} color={priorityColor} hvColor={priorityColor} selected={true} colorIconOnly={true} />}
        <Icon
            value='options'
            size='1.1em'
            fillOnHover={true}
            hvColor={colors?.text}
            style={{ padding: 5 }}
            hvBg={colors?.bg3}
            onClick={(e) => openOptions(e, task, isFirst, isLast)}
        />
    </Row>
});
