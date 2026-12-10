"use client";

import React from "react";
import { PlaylistFormDialog } from "@/components/playlist/playlist-form-dialog";
import { PlaylistRes } from "@/types/playlist";

export interface CreatePlaylistDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (playlist: PlaylistRes) => void;
}

export function CreatePlaylistDialog({
  isOpen,
  onClose,
  onCreated,
}: CreatePlaylistDialogProps) {
  return (
    <PlaylistFormDialog
      mode="create"
      isOpen={isOpen}
      onClose={onClose}
      onSuccess={onCreated}
    />
  );
}
