import React from "react";
import { icons } from "lucide-react";

export const Icon = ({
  name,
  color,
  size = 24,
  className,
}: {
  name: string;
  color?: string;
  size?: number;
  className?: string;
}) => {
  const IconComponent = (icons as Record<string, any>)[name] || icons.Sparkles;
  return <IconComponent color={color} size={size} className={className} />;
};

