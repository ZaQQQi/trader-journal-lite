import { memo } from 'react';
import NotepadAttachModal from '@/notepad/NotepadAttachModal';
import NotepadEntryForm from '@/notepad/NotepadEntryForm';
import NotepadEntryList from '@/notepad/NotepadEntryList';
import NotepadLightbox from '@/notepad/NotepadLightbox';
import NotepadSectionsModal from '@/notepad/NotepadSectionsModal';
import { useNotepadView } from '@/notepad/useNotepadView';
export default memo(function NotepadView() {
  const vm = useNotepadView();

  return (
    <div className="space-y-4">
      <NotepadEntryForm {...vm} />
      <NotepadEntryList {...vm} />
      <NotepadAttachModal {...vm} />
      <NotepadSectionsModal {...vm} />
      <NotepadLightbox t={vm.t} lightbox={vm.lightbox} setLightbox={vm.setLightbox} />
    </div>
  );
});
