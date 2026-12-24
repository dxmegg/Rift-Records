import { createContext, useContext } from "react";

// A list page turns every hover tooltip off for what it renders, shared components included
export const HoverTipsContext = createContext(true);
export const useHoverTips = () => useContext(HoverTipsContext);
