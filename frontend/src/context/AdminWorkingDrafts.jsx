import { useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { AdminWorkingDraftsContext } from "./useAdminWorkingDraft";

function WorkingDrafts({ children }) {
    const [drafts] = useState(() => {
        const entries = new Map();
        return {
            get: key => entries.get(key),
            save: (key, draft, expectedValues) => {
                if (expectedValues && entries.get(key)?.values !== expectedValues) return;
                if (draft) entries.set(key, draft);
                else entries.delete(key);
            },
            hasChanges: () => entries.size > 0,
        };
    });

    useEffect(() => {
        function warnOnLeave(event) {
            if (!drafts.hasChanges()) return;
            event.preventDefault();
            event.returnValue = "";
        }
        window.addEventListener("beforeunload", warnOnLeave);
        return () => window.removeEventListener("beforeunload", warnOnLeave);
    }, [drafts]);

    return <AdminWorkingDraftsContext.Provider value={drafts}>{children}</AdminWorkingDraftsContext.Provider>;
}

export default function AdminWorkingDrafts({ children }) {
    const { user } = useAuth();
    return <WorkingDrafts key={user?.is_admin ? user.id : "guest"}>{children}</WorkingDrafts>;
}
