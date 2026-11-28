import { useRef } from "react"
import { Column } from "../../common/dom"
import { FileRow, FolderRow } from "../../common/file"


export const FilesCollection = ({ colors, files, folders, refresh, onFileChanged }) => {
    // Track IDs present at initial mount so newly-added items animate in immediately.
    const initialIdsRef = useRef(null);

    if (initialIdsRef.current === null) {
        initialIdsRef.current = new Set([
            ...(folders ?? []).map((f) => f.id),
            ...(files ?? []).map((f) => f.id),
        ]);
    }

    const animIndex = (id, index) => initialIdsRef.current.has(id) ? index : 0;

    return <Column style={{gap: 4, padding: '0px 10px 10px 10px', marginTop: 10, overflowY: 'auto', scrollbarWidth: 'thin'}}>
        
            {folders?.map((folder, i) => <FolderRow
                key={folder.id}
                index={animIndex(folder.id, i)}
                folder={folder}
                colors={colors}
                refresh={refresh}
                onFileChanged={onFileChanged}
            />)}

            {files?.map((file, i) => <FileRow
                key={file.id}
                index={animIndex(file.id, (folders?.length ?? 0) + i)}
                file={file}
                colors={colors}
                refresh={refresh}
                onFileChanged={onFileChanged}
            />)}
    </Column>
}