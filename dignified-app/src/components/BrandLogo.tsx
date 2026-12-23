import React from "react";
import { Image, type ImageStyle, type StyleProp } from "react-native";

const brandIcon = require("../../assets/brand/app-icon.png");

type BrandLogoProps = {
  size?: number;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
};

/** Dignified Media's official gold emblem on its navy brand background. */
export function BrandLogo({
  size = 40,
  style,
  accessibilityLabel = "Dignified Media"
}: BrandLogoProps) {
  return (
    <Image
      source={brandIcon}
      resizeMode="contain"
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[{ width: size, height: size, borderRadius: Math.round(size * 0.18) }, style]}
    />
  );
}
