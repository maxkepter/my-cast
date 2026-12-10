"use client";

import React from "react";
import { PlaylistFormDialog } from "@/components/playlist/playlist-form-dialog";
import { PlaylistRes } from "@/types/playlist";

export interface EditPlaylistDialogProps {
  isOpen: boolean;
  playlist: PlaylistRes | null;
  onClose: () => void;
  onUpdated?: (playlist: PlaylistRes) => void;
}

export function EditPlaylistDialog({
  isOpen,
  playlist,
  onClose,
  onUpdated,
}: EditPlaylistDialogProps) {
  return (
    <PlaylistFormDialog
      mode="edit"
      isOpen={isOpen}
      playlist={playlist}
      onClose={onClose}
      onSuccess={onUpdated}
    />
  );
}
