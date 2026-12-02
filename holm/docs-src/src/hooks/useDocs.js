import { useState, useEffect, useCallback, useMemo } from 'react';
import * as db from '../lib/db';

/**
 * Docs Data Hook
 *
 * Manages all docs and tag operations:
 * - Fetch docs and tags
 * - Create, update, delete docs
 * - Create, update, delete tags
 * - Search functionality
 */
export function useDocs(userHash, loadWorkspace = true) {
  const [docs, setDocs] = useState([]);
  const [tags, setTags] = useState([]);
  const [activeTag, setActiveTag] = useState(null); // null = All Docs view
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);

  /**
   * Fetch all data for the user
   */
  const fetchData = useCallback(async () => {
    if (!userHash) {
      setHasLoaded(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      
      const userData = await db.getUserData(userHash);

      setDocs(userData?.docs || []);
      setTags(userData?.tags || []);
      setHasLoaded(true);
    } catch (error) {
      console.error('Failed to fetch data:', error);
      setLoadError('Could not load docs. Please try again.');
      setHasLoaded(true);
    }

    setIsLoading(false);
  }, [userHash]);

  // Used by deep links before the background workspace list has arrived.
  // Keeping this separate prevents an individual document fetch from replacing
  // the list state while the full response is still in flight.
  const getDoc = useCallback((docId) => db.getDoc(userHash, docId), [userHash]);

  /**
   * Create a new doc
   */
  const createDoc = useCallback(async (docData) => {
    if (!userHash) return null;

    const result = await db.createDoc(userHash, docData);
    // db.createDoc should return the created doc, not assume it's first
    const createdDoc = result.docs?.[0] || result;

    if (createdDoc) {
      setDocs(prev => [createdDoc, ...prev]);
    }
    return createdDoc;
  }, [userHash]);

  /**
   * Update an existing doc
   */
  const updateDoc = useCallback(async (docId, updates) => {
    if (!userHash) return null;

    const updatedDoc = await db.updateDoc(userHash, docId, updates);
    if (updatedDoc) {
      setDocs(prev =>
        prev.map(doc =>
          doc.id === docId ? updatedDoc : doc
        )
      );
    }
    return updatedDoc;
  }, [userHash]);

  /**
   * Delete a doc
   */
  const deleteDoc = useCallback(async (docId) => {
    if (!userHash) return false;

    const success = await db.deleteDoc(userHash, docId);
    if (success) {
      setDocs(prev => prev.filter(doc => doc.id !== docId));
    }
    return success;
  }, [userHash]);

  /**
   * Create a new tag
   */
  const createTag = useCallback(async (tagData) => {
    if (!userHash) return null;

    const newTag = await db.createTag(userHash, tagData);
    setTags(prev => [...prev, newTag]);
    return newTag;
  }, [userHash]);

  /**
   * Update a tag
   */
  const updateTag = useCallback(async (tagId, updates) => {
    if (!userHash) return null;

    const updatedTag = await db.updateTag(userHash, tagId, updates);
    if (updatedTag) {
      setTags(prev =>
        prev.map(tag =>
          tag.id === tagId ? updatedTag : tag
        )
      );
    }
    return updatedTag;
  }, [userHash]);

  /**
   * Delete a tag
   */
  const deleteTag = useCallback(async (tagId) => {
    if (!userHash) return false;

    const success = await db.deleteTag(userHash, tagId);
    if (success) {
      setTags(prev => prev.filter(tag => tag.id !== tagId));
      // Suite tag deletion removes tagged docs too, not just the label.
      setDocs(prev => prev.filter(doc => doc.tagId !== tagId));
      // Workdeck's suite-wide Delete Tag deletes single-tag documents (and
      // their public snapshots); keep Docs' local list in sync immediately.
      setDocs(prev => prev.filter(doc => doc.tagId !== tagId));

      // Clear active tag if it was deleted
      if (activeTag === tagId) {
        setActiveTag(null);
      }
    }
    return success;
  }, [userHash, activeTag]);

  /**
   * Get filtered docs based on active tag and search
   */
  const getFilteredDocs = useCallback(() => {
    // Make sure docs is an array
    if (!Array.isArray(docs)) {
      return [];
    }

    let filtered = docs;

    // Previously archived docs remain visible now that archive is no longer available.

    // Apply search filter - searches across all tags when there's a search query
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(doc =>
        doc.title.toLowerCase().includes(query) ||
        doc.content.toLowerCase().includes(query)
      );
    } else if (activeTag) {
      filtered = filtered.filter(doc => doc.tagId === activeTag);
    }
    // If activeTag is null (All Docs view), show all docs (already done above)

    // Legacy pin flags no longer affect ordering. Never sort React state in place.
    return [...filtered].sort((a, b) => {
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });
  }, [docs, activeTag, searchQuery]);

  // Fetch data when user hash changes
  useEffect(() => {
    if (loadWorkspace) fetchData();
  }, [fetchData, loadWorkspace]);

  // Memoize filtered docs to avoid expensive filtering on every render
  const filteredDocs = useMemo(getFilteredDocs, [getFilteredDocs]);

  return {
    docs,
    tags,
    activeTag,
    searchQuery,
    isLoading,
    hasLoaded,
    loadError,
    filteredDocs,
    getDoc,
    setActiveTag,
    setSearchQuery,
    createDoc,
    updateDoc,
    deleteDoc,
    createTag,
    updateTag,
    deleteTag,
    refreshData: fetchData
  };
}
