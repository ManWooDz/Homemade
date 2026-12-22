import { createContext, useCallback, useContext, useState } from "react";

export const AdminWorkingDraftsContext = createContext(null);

export function useAdminWorkingDraft(key) {
    const drafts = useContext(AdminWorkingDraftsContext);
    const [restored] = useState(() => drafts.get(key));
    const remember = useCallback((snapshot, expectedValues) => drafts.save(key, snapshot, expectedValues), [drafts, key]);
    return { restored, remember };
}
