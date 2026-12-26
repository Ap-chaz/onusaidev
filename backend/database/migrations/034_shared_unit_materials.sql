ALTER TABLE materials
  ADD COLUMN shared_unit_code VARCHAR(32) NULL DEFAULT NULL AFTER unit_id,
  ADD KEY materials_shared_unit_idx (shared_unit_code);
