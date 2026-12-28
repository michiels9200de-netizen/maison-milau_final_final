import React from 'react';
import {
  Sparkles,
  Shield,
  Compass,
  Award,
  Crown,
  Flame,
  Layers,
  Gift,
  Coffee,
  RefreshCw,
} from 'lucide-react';

export interface CollectionThemeConfig {
  name: string;
  badgeLabel: string;
  badgeIcon: 'sparkles' | 'shield' | 'compass' | 'award' | 'crown' | 'flame' | 'layers' | 'gift' | 'coffee' | 'refresh';
  subtitle: string;
  description: string;
  containerBg: string;
  glowColor: string;
  borderColor: string;
  badgeStyle: string;
  titleColor: string;
  subtitleColor: string;
  descColor: string;
  dividerColor: string;
  countBadgeStyle: string;
  isDarkTheme: boolean;
}

const SINGLE_ORIGIN_THEME: CollectionThemeConfig = {
  name: 'Single Origin Collectie',
  badgeLabel: 'Specialty Grade · SCA 85,5 – 89,0',
  badgeIcon: 'layers',
  subtitle: 'Herkomst · Terroir · Volledig traceerbaar',
  description:
    'Zeven zorgvuldig geselecteerde Single Origin koffies uit Rwanda, Ethiopië, Thailand, Oeganda, Indonesië, Kenia en Colombia.',
  containerBg: 'bg-[#F8F6F2]',
  glowColor: 'from-amber-200/20 via-stone-200/10 to-transparent',
  borderColor: 'border-stone-200',
  badgeStyle: 'bg-stone-900 text-amber-50 border border-stone-800',
  titleColor: 'text-stone-900',
  subtitleColor: 'text-amber-900',
  descColor: 'text-stone-600',
  dividerColor: 'border-stone-200',
  countBadgeStyle: 'bg-stone-100 text-stone-700 border border-stone-200',
  isDarkTheme: false,
};

export const COLLECTION_THEMES: Record<string, CollectionThemeConfig> = {
  'Single Origins': SINGLE_ORIGIN_THEME,
  'Single Origin': SINGLE_ORIGIN_THEME,
};

export const CATALOGUE_COLLECTION_ORDER = ['Single Origin'] as const;

export const WEBSHOP_COLLECTION_ORDER = ['Single Origins'] as const;

export const renderBadgeIcon = (iconName: CollectionThemeConfig['badgeIcon']) => {
  const iconProps = { className: 'w-3 h-3 shrink-0' };
  switch (iconName) {
    case 'sparkles':
      return <Sparkles {...iconProps} />;
    case 'shield':
      return <Shield {...iconProps} />;
    case 'compass':
      return <Compass {...iconProps} />;
    case 'award':
      return <Award {...iconProps} />;
    case 'crown':
      return <Crown {...iconProps} />;
    case 'flame':
      return <Flame {...iconProps} />;
    case 'layers':
      return <Layers {...iconProps} />;
    case 'gift':
      return <Gift {...iconProps} />;
    case 'coffee':
      return <Coffee {...iconProps} />;
    case 'refresh':
      return <RefreshCw {...iconProps} />;
    default:
      return <Layers {...iconProps} />;
  }
};
