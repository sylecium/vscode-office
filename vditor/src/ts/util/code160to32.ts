export const code160to32 = (text: string) => {
    // Convert non-breaking spaces to spaces
    return text.replace(/\u00a0/g, " ");
};
