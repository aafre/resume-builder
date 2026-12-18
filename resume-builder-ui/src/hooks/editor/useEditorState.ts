// src/hooks/editor/useEditorState.ts

import { useState, useCallback, useMemo, Dispatch, SetStateAction } from 'react';
import type { ContactInfo, Section } from '../../types';

/**
 * Type representing the original template data used for reset functionality.
 */
export type OriginalTemplateData = {
  contactInfo: ContactInfo;
  sections: Section[];
};

/**
 * Interface defining the return value of useEditorState hook.
 * Manages core editor state including contact info, sections, template metadata, and loading states.
 */
export interface UseEditorStateReturn {
  // Core resume data
  contactInfo: ContactInfo | null;
  sections: Section[];
  templateId: string | null;

  // Template metadata
  supportsIcons: boolean;
  originalTemplateData: OriginalTemplateData | null;

  // Loading states
  loading: boolean;
  loadingError: string | null;

  // Setters - expose full Dispatch type to support functional updates
  setContactInfo: Dispatch<SetStateAction<ContactInfo | null>>;
  setSections: Dispatch<SetStateAction<Section[]>>;
  setTemplateId: Dispatch<SetStateAction<string | null>>;
  setSupportsIcons: Dispatch<SetStateAction<boolean>>;
  setOriginalTemplateData: Dispatch<SetStateAction<OriginalTemplateData | null>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setLoadingError: Dispatch<SetStateAction<string | null>>;

  // Helper functions
  updateSection: (index: number, updatedSection: Section) => void;
  switchTemplate: (id: string) => void;
}

/**
 * Custom hook for managing core editor state.
 *
 * Extracted from Editor.tsx to improve component organization and testability.
 * Manages resume data (contact info, sections), template metadata, and loading states.
 *
 * @returns {UseEditorStateReturn} Object containing all state values, setters, and helper functions
 */
export const useEditorState = (): UseEditorStateReturn => {
  // Core resume data state
  const [contactInfo, setContactInfo] = useState<ContactInfo | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);

  // Template metadata state
  const [supportsIcons, setSupportsIcons] = useState(false);
  const [originalTemplateData, setOriginalTemplateData] = useState<OriginalTemplateData | null>(null);

  // Loading states
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);

  /**
   * Updates a specific section at the given index.
   * Creates a new array with the updated section to maintain immutability.
   * Uses functional update form to prevent stale closures and maintain stable reference.
   *
   * @param {number} index - The index of the section to update
   * @param {Section} updatedSection - The new section data
   */
  const updateSection = useCallback(
    (index: number, updatedSection: Section) => {
      setSections((currentSections) => {
        if (index < 0 || index >= currentSections.length) {
          console.warn(`Attempted to update section at out-of-bounds index: ${index}`);
          return currentSections;
        }
        const newSections = [...currentSections];
        newSections[index] = updatedSection;
        return newSections;
      });
    },
    []
  );

  /**
   * Switch the open resume to another template. Content is shared across
   * templates, so only the template fields change; sections (icons included)
   * stay as they are and reappear if the user switches back.
   */
  const switchTemplate = useCallback((id: string) => {
    setTemplateId(id);
    // Same rule as app.py get_template_data: only this template shows icons.
    setSupportsIcons(id === 'modern-with-icons');
  }, []);

  // Return stable object with useMemo to prevent unnecessary re-renders
  return useMemo(
    () => ({
      // Core resume data
      contactInfo,
      sections,
      templateId,

      // Template metadata
      supportsIcons,
      originalTemplateData,

      // Loading states
      loading,
      loadingError,

      // Setters
      setContactInfo,
      setSections,
      setTemplateId,
      setSupportsIcons,
      setOriginalTemplateData,
      setLoading,
      setLoadingError,

      // Helper functions
      updateSection,
      switchTemplate,
    }),
    [
      contactInfo,
      sections,
      templateId,
      supportsIcons,
      originalTemplateData,
      loading,
      loadingError,
    ]
  );
};
