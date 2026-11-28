import { OpenRouterPlugin } from "./openrouter/OpenRouterPlugin";



export const PLUGIN_REGISTRY = [
    {
        id: 'openrouter',
        label: 'OpenRouter',
        icon: 'ai',
        description: 'Access AI models via the OpenRouter API.',
        accentKey: 'teal',
        Component: OpenRouterPlugin,
    },
];
