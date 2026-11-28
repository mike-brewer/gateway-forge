import { memo, useCallback, useMemo, useRef } from "react";
import { SectionWrapper } from "./SectionWrapper";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { useMentionResolver, useMentionsOnSectionsChange } from "../../workspaces/editor/utils/mention";
import { ParagraphSection } from "../../workspaces/editor/sections/ParagraphSection";
import { Column } from "../../common/dom";




export const SnippetSection = memo(function SnippetSection({ section, colors, deleteSection, updateSection, entityId}) {
    const snipRef = useRef(null);
    const getEntityColor = useGetEntityColor(colors);

    const snipSections = useMemo(() => [section], [section]);

    const handleUpdate = useCallback((id, patch) => {
        updateSection(section?.id, { content: patch?.content });
    }, [section?.id, updateSection]);

    const resolveMention = useMentionResolver(colors, getEntityColor);
    useMentionsOnSectionsChange(snipRef, snipSections, resolveMention);

    

    return <SectionWrapper section={section} colors={colors} deleteSection={deleteSection}>
        <Column ref={snipRef} style={{border: `2px solid ${colors?.bg1}`, background: colors?.bg}}>
            <ParagraphSection 
                section={section}
                updateSection={handleUpdate}
                isIsolated={true}
                padding={'5px 10px'}
                fontSize={14}
                colors={colors}
                entityId={entityId}
            />
        </Column>
    </SectionWrapper>
});