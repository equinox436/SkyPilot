-- Phase 7: a lost refresh response must not sign the user out.
--
-- Rotation marks the used token instead of deleting it, so a client whose
-- reply never arrived can present the same token again for a short grace
-- window and receive a replacement. After the window the token is dead.
ALTER TABLE refresh_tokens ADD COLUMN replaced_at TIMESTAMPTZ;
