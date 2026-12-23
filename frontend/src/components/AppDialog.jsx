import { useId } from "react";

export default function AppDialog({ dialogRef, title, description, children, busy = false, onClose }) {
    const id = useId();
    return <dialog ref={dialogRef} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
        onCancel={event => { if (busy) event.preventDefault(); }}
        onClose={onClose}
        className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-[0_12px_40px_rgba(17,24,39,0.24)] backdrop:bg-gray-900/45">
        <h2 id={`${id}-title`} className="text-balance text-xl font-bold leading-normal wrap-anywhere">{title}</h2>
        {description && <p id={`${id}-description`} className="mt-2 whitespace-pre-wrap wrap-anywhere text-pretty text-sm leading-relaxed text-gray-700">{description}</p>}
        {children}
    </dialog>;
}
