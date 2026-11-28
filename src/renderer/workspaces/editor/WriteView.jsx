import { Column } from "../../common/dom"
import { DocumentControls } from "./DocumentControls";
import { WriteGWFEditor } from "./WriteGWFEditor"
import { WriteMarkdownEditor } from "./WriteMarkdownEditor"






export const WriteView = (params) => {



    return params?.doc && <Column style={{flexGrow: 1, position: 'relative', overflow: 'hidden'}}>

        {params?.showDocumentControls && <DocumentControls {...params} />}

        {params?.editorType === 'gatewayforge' && <WriteGWFEditor {...params} />}
        {params?.editorType === 'markdown' && <WriteMarkdownEditor {...params} />}
    
    </Column>
};

