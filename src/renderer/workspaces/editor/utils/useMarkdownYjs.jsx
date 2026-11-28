import { useState, useEffect, useRef, useCallback } from 'react';
import { useDocumentsStore } from '../../../stores/useDocumentsStore';

/**
 * Hook to manage markdown content with Yjs collaboration
 * Uses IPC to sync with the main process Y.Text instance
 */
export function useMarkdownContent(documentId, initialContent = "") {
  const [content, setContent] = useState(initialContent);
  const [isReady, setIsReady] = useState(false);
  const contentRef = useRef(content);
  contentRef.current = content;
  
  // Load initial content from Y.Text
  useEffect(() => {
    if (!documentId) {
      setContent(initialContent);
      setIsReady(false);
      return;
    }

    const loadContent = async () => {
      try {
        const api = window?.api?.documents;
        if (!api?.getMarkdownText) {
          console.warn('window.api.documents.getMarkdownText is not available');
          setContent(initialContent);
          setIsReady(false);
          return;
        }

        const result = await api.getMarkdownText(documentId);
        
        if (result.success) {
          setContent(result.content || "");
          setIsReady(true);
        } else {
          console.warn('Failed to get markdown content:', result.error);
          setContent(initialContent);
          setIsReady(false);
        }
      } catch (error) {
        console.error('Error loading markdown content:', error);
        setContent(initialContent);
        setIsReady(false);
      }
    };

    loadContent();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]); // intentionally omit initialContent — Y.Text is source of truth after first load

  // Update local state and document store when content changes locally.
  // Yjs sync is handled by applyDelta in WriteMarkdownEditor — this only
  // keeps React state and the documents store in sync immediately.
  const updateContent = useCallback((newContent) => {
    if (!documentId || contentRef.current === newContent) return;
    
    setContent(newContent);
    
    // Update the document store immediately for other components that read markdown
    const documentStore = useDocumentsStore.getState();
    const currentDoc = documentStore.getLocal(documentId);
    if (currentDoc) {
      documentStore.upsertMany([{ 
        ...currentDoc,
        markdown: newContent, 
        updated_at: Date.now() 
      }]);
    }
  }, [documentId]);

  return { content, setContent, contentRef, updateContent, isReady };
}

/**
 * Hook to listen for remote markdown updates from collaboration
 * Integrates with existing document collaboration system
 */
export function useMarkdownCollaboration(documentId, onContentUpdate) {
  useEffect(() => {
    if (!documentId || !onContentUpdate) return;

    // Subscribe to document updates
    const subscribeToUpdates = async () => {
      try {
        const api = window?.api?.documents;
        if (!api?.subscribe) {
          console.warn('window.api.documents.subscribe is not available');
          return;
        }

        const subId = `markdown-${documentId}`;
        await api.subscribe(subId);

        // Listen for updates using the documents API
        const cleanup = api.onUpdate(({ subId: updateSubId, update, meta }) => {
          if (updateSubId !== subId) return;
          
          // Get updated content and notify both callback and document store
          api.getMarkdownText(documentId)
            .then(result => {
              if (result.success && result.content !== undefined) {
                onContentUpdate(result.content);
                
                // Update document store to trigger other components
                const documentStore = useDocumentsStore.getState();
                const currentDoc = documentStore.getLocal(documentId);
                if (currentDoc) {
                  documentStore.upsertMany([{ 
                    ...currentDoc,
                    markdown: result.content, 
                    updated_at: Date.now() 
                  }]);
                }
              }
            })
            .catch(console.error);
        });

        return () => {
          if (cleanup && typeof cleanup === 'function') cleanup();
          api.unsubscribe(subId).catch(console.error);
        };
      } catch (error) {
        console.error('Failed to subscribe to document updates:', error);
      }
    };

    const cleanup = subscribeToUpdates();
    
    return () => {
      if (cleanup && typeof cleanup.then === 'function') {
        cleanup.then(fn => fn && fn());
      }
    };
  }, [documentId, onContentUpdate]);
}

/**
 * Combined hook for markdown content with collaboration
 */
export function useCollaborativeMarkdown(documentId, initialContent = "") {
  const { content, setContent, contentRef, updateContent, isReady } = useMarkdownContent(documentId, initialContent);
  const [remoteUpdateCount, setRemoteUpdateCount] = useState(0);

  // Use a ref so handleRemoteUpdate never becomes stale. Without this, it
  // would recreate on every content change, causing useMarkdownCollaboration
  // to re-subscribe on every keystroke (subscription churn / rate-limit flood).
  const handleRemoteUpdate = useCallback((newContent) => {
    // Compare against the ref (always current) rather than closing over state.
    if (newContent !== contentRef.current) {
      setContent(newContent);
      setRemoteUpdateCount(prev => prev + 1);
    }
  }, []); // stable — reads contentRef instead of content state
  
  useMarkdownCollaboration(documentId, handleRemoteUpdate);
  
  return { 
    content, 
    updateContent, 
    isReady, 
    remoteUpdateCount // Can be used to trigger CodeMirror updates
  };
}