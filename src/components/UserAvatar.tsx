import React, { useState } from 'react';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  className?: string;
}

/** Avatar image with a letter fallback when the image is missing or fails to load. */
export const UserAvatar: React.FC<UserAvatarProps> = ({ src, name, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name ? `${name} avatar` : ''}
        onError={() => setFailed(true)}
        className={`${className} object-cover`}
      />
    );
  }

  return (
    <div className={`${className} flex items-center justify-center bg-brand-600 text-white font-bold`}>
      {(name || 'U').charAt(0).toUpperCase()}
    </div>
  );
};
