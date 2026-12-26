import { useState, useEffect, useCallback, useRef } from 'react';
import { ContactInfo, Section, SaveStatus } from '../types';
import { apiClient, ApiError, AuthError } from '../lib/api-client';

interface ResumeData {
  contact_info: ContactInfo;
  sections: Section[];
  template_id: string;
}

interface IconRegistry {
  [filename: string]: File | string; // File object or base64 string
}

interface UseCloudSaveOptions {
  resumeId: string | null;
  resumeData: ResumeData;
  icons: IconRegistry;
  enabled: boolean; // Only save if user is authenticated
  session: any | null; // Session from AuthContext
}

interface UseCloudSaveReturn {
  saveStatus: SaveStatus;
  lastSaved: Date | null;
  saveNow: () => Promise<string | null>; // Returns resume ID on success
  resumeId: string | null;
}

const DEBOUNCE_DELAY = 800; // 800ms - Google Docs-like speed

type UnsavedEdit = Pick<UseCloudSaveOptions['resumeData'], 'contact_info' | 'sections' | 'template_id'>;
const unsavedKey = (resumeId: string) => `efr-unsaved-${resumeId}`;

/**
 * Edits the last page in this tab left unsaved, once. A reload can fetch the
 * resume before that page's closing save lands, so these win over the fetched copy.
 */
export function takeUnsavedEdit(resumeId: string): UnsavedEdit | null {
  try {
    const raw = sessionStorage.getItem(unsavedKey(resumeId));
    sessionStorage.removeItem(unsavedKey(resumeId));
    const { at, ...edit } = JSON.parse(raw ?? 'null') ?? {};
    // Older than a minute: the closing save has landed, and another device may have edited since
    return Date.now() - at < 60_000 ? edit : null;
  } catch {
    return null; // storage blocked
  }
}

export function useCloudSave({
  resumeId,
  resumeData,
  icons,
  enabled,
  session
}: UseCloudSaveOptions): UseCloudSaveReturn {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [currentResumeId, setCurrentResumeId] = useState<string | null>(resumeId);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const previousDataRef = useRef<string>('');
  // Unsaved means savedRevRef < editRevRef. A flush omits icons, so it never advances savedRevRef.
  const editRevRef = useRef(0);
  const savedRevRef = useRef(0);
  const flushedRevRef = useRef(0);

  // Cache for base64 conversions to prevent redundant FileReader operations
  // Maps a composite key (name-size-lastModified) to the base64 string
  const base64CacheRef = useRef<Record<string, string>>({});

  // Function to convert File or base64 to base64 string, utilizing the cache
  const iconToBase64 = async (icon: File | string): Promise<string> => {
    if (typeof icon === 'string') {
      return icon; // Already base64
    }

    // Generate a unique cache key based on file properties
    const cacheKey = `${icon.name}-${icon.size}-${icon.lastModified}`;

    // Return cached base64 if available
    if (base64CacheRef.current[cacheKey]) {
      return base64CacheRef.current[cacheKey];
    }

    // Convert File to base64
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        // Cache the result for future saves
        base64CacheRef.current[cacheKey] = result;
        resolve(result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(icon);
    });
  };

  // Function to save to cloud.
  // `flush` = page is closing: send without icons via keepalive so the browser
  // doesn't cancel it (keepalive bodies cap at ~64KB); the next save sends icons.
  const saveToCloud = useCallback(async (flush = false): Promise<string | null> => {
    if (!enabled) {
      console.log('Cloud save disabled (user not authenticated)');
      return null;
    }

    const rev = editRevRef.current;

    try {
      setSaveStatus('saving');

      // Use session from AuthContext instead of calling getSession()
      if (!session) {
        throw new Error('No active session');
      }

      // Validate icon sizes and convert to base64 (parallel for performance)
      const MAX_ICON_SIZE = 50 * 1024; // 50KB (matches database constraint)

      // Start all conversions in parallel using Promise.all()
      const iconPromises = Object.entries(flush ? {} : icons).map(async ([filename, iconData]) => {
        // Get file size
        let fileSize = 0;
        if (iconData instanceof File) {
          fileSize = iconData.size;
        } else if (typeof iconData === 'string') {
          // Estimate size from base64 string (approximate)
          // Base64 is ~33% larger than binary, so decode to get actual size
          const base64Data = iconData.split(',')[1] || iconData;
          fileSize = Math.ceil((base64Data.length * 3) / 4);
        }

        // Skip oversized icons
        if (fileSize > MAX_ICON_SIZE) {
          const sizeKB = Math.round(fileSize / 1024);
          console.warn(`Skipping oversized icon: ${filename} (${sizeKB}KB exceeds 50KB limit)`);
          // Note: We skip silently here since validation should have happened in registerIcon
          // This is a safety net for edge cases
          return null; // Return null for oversized icons
        }

        // Convert to base64 (runs in parallel for all icons)
        return {
          filename,
          data: await iconToBase64(iconData)
        };
      });

      // Wait for all conversions to complete
      const iconResults = await Promise.all(iconPromises);

      // Filter out null results (oversized icons)
      const iconsArray = iconResults.filter(result => result !== null) as Array<{ filename: string; data: string }>;

      // Generate smart title
      const generateTitle = (): string => {
        // Priority 1: First job title from Experience section
        const experienceSection = resumeData.sections.find(
          s => s.type === 'experience'
        );
        if (experienceSection && Array.isArray(experienceSection.content) &&
            experienceSection.content.length > 0) {
          const firstJob = experienceSection.content[0];
          if (typeof firstJob === 'object' && firstJob !== null && 'title' in firstJob && firstJob.title) {
            return firstJob.title; // e.g., "Senior Product Manager"
          }
        }

        // Priority 2: Name + Template
        if (resumeData.contact_info.name) {
          const templateName = resumeData.template_id
            .split('-')
            .map(w => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          return `${resumeData.contact_info.name} - ${templateName}`;
        }

        // Priority 3: Fallback to date
        const now = new Date();
        return `Resume - ${now.toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric'
        })}`;
      };

      // Prepare request payload
      const payload = {
        id: currentResumeId,
        title: generateTitle(),
        template_id: resumeData.template_id,
        contact_info: resumeData.contact_info,
        sections: resumeData.sections,
        // Omitted (not []) on flush so the backend keeps existing icons
        ...(flush ? {} : { icons: iconsArray })
      };

      // Safety check: Prevent creating duplicates when editing existing resume
      if (!currentResumeId && window.location.pathname.includes('/editor/')) {
        console.error('Attempted to save with null ID while on editor page with resumeId in URL');
        setSaveStatus('error');
        return null;
      }

      // Save to backend using centralized API client
      // (handles auth automatically, 401/403 interceptor, and error handling)
      const result = await apiClient.post('/api/resumes', payload, { keepalive: flush });
      if (!flush) {
        savedRevRef.current = Math.max(savedRevRef.current, rev);
        if (currentResumeId && savedRevRef.current >= editRevRef.current) takeUnsavedEdit(currentResumeId);
      }

      // Update resume ID if this was a new resume
      if (!currentResumeId && result.resume_id) {
        setCurrentResumeId(result.resume_id);
      }

      setSaveStatus('saved');
      setLastSaved(new Date());
      console.log('Cloud save successful:', result.resume_id);

      return result.resume_id;

    } catch (error) {
      console.error('Cloud save failed:', error);
      setSaveStatus('error');

      // Re-throw RESUME_LIMIT_REACHED errors for handling in UI
      if (error instanceof ApiError && error.data?.error_code === 'RESUME_LIMIT_REACHED') {
        throw new Error('RESUME_LIMIT_REACHED');
      }

      // If auth error, clear debounce timer to prevent retry loop
      if (error instanceof AuthError) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
      }

      // AuthError (401/403) is already handled by apiClient (sign-out + toast)
      // Just return null for other errors
      return null;
    }
  }, [enabled, currentResumeId, resumeData, icons, session]);

  // Latest saveToCloud for timers and listeners: re-renders must not reset or cancel a pending save
  const saveToCloudRef = useRef(saveToCloud);
  const resumeDataRef = useRef(resumeData);
  useEffect(() => {
    saveToCloudRef.current = saveToCloud;
    resumeDataRef.current = resumeData;
  }, [saveToCloud, resumeData]);

  // Manual save function (bypasses debounce)
  const saveNow = useCallback(async (): Promise<string | null> => {
    // Cancel any pending debounced save
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    return await saveToCloud();
  }, [saveToCloud]);

  // Debounced auto-save effect
  useEffect(() => {
    if (!enabled) {
      return;
    }

    // Calculate icon metadata for robust change detection
    // Include size to detect icon replacements with same filename
    const iconMetadata = Object.entries(icons).reduce((acc, [filename, iconData]) => {
      let size = 0;
      if (iconData instanceof File) {
        size = iconData.size;
      } else if (typeof iconData === 'string') {
        // Estimate size from base64 string
        const base64Data = iconData.split(',')[1] || iconData;
        size = Math.ceil((base64Data.length * 3) / 4);
      }
      acc[filename] = size;
      return acc;
    }, {} as Record<string, number>);

    // Serialize current data for comparison
    const currentData = JSON.stringify({
      contact_info: resumeData.contact_info,
      sections: resumeData.sections,
      template_id: resumeData.template_id,
      iconMetadata  // Use metadata (filename + size) instead of just filenames
    });

    // Skip if data hasn't changed
    if (currentData === previousDataRef.current) {
      return;
    }

    previousDataRef.current = currentData;
    editRevRef.current += 1;

    // Clear existing timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Set new debounce timer
    // Note: saveToCloud() will set status to 'saving' when it actually starts (after debounce)
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      console.log('Debounced cloud save triggered');
      saveToCloudRef.current().catch(error => {
        console.error('Debounced save error:', error);
      });
    }, DEBOUNCE_DELAY);
  }, [enabled, resumeData, icons]);

  // In-app navigation: save now instead of dropping the pending timer
  useEffect(() => () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (savedRevRef.current < editRevRef.current) {
      saveToCloudRef.current().catch(error => {
        console.error('Unmount save error:', error);
      });
    }
  }, []);

  // Tab hidden or page closing: a normal fetch is cancelled on unload, so send a keepalive copy.
  // The debounce timer keeps running, so a page that lives on still gets the full save with icons.
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const flush = () => {
      const rev = editRevRef.current;
      // hidden and pagehide fire back to back: one flush per revision
      if (savedRevRef.current >= rev || flushedRevRef.current === rev) return;
      flushedRevRef.current = rev;
      try {
        const { contact_info, sections, template_id } = resumeDataRef.current;
        if (currentResumeId) {
          sessionStorage.setItem(unsavedKey(currentResumeId), JSON.stringify({ at: Date.now(), contact_info, sections, template_id }));
        }
      } catch {
        /* storage blocked or full: the keepalive below still goes out */
      }
      saveToCloudRef.current(true).catch(error => {
        console.error('Flush save error:', error);
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
      else flushedRevRef.current = 0; // back on the page: the next hide may retry
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flush);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flush);
    };
  }, [enabled, currentResumeId]);

  return {
    saveStatus,
    lastSaved,
    saveNow,
    resumeId: currentResumeId
  };
}
