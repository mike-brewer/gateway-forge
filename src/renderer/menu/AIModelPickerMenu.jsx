import { ModelPicker } from '../sidebars/plugins/openrouter/ModelPicker';

/**
 * Renders the ModelPicker inside the menu layer.
 *
 * Open via:
 *   useMenuStore.getState().openRoot('ai-model-picker', {
 *       type: 'ai-model-picker',
 *       position: { x, y },
 *       models, activeModelId, modelsLoading,
 *       onSelect: (modelId) => void,
 *   });
 */
export const AIModelPickerMenu = ({ menu, onClose, colors }) => (
    <ModelPicker
        hideTopSection={true}
        colors={colors}
        models={menu.models ?? []}
        activeModelId={menu.activeModelId}
        modelsLoading={menu.modelsLoading ?? false}
        defaultOpen
        onSelect={(id) => {
            menu.onSelect?.(id);
            onClose();
        }}
    />
);
