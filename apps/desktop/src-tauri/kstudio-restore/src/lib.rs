//! kstudio-restore — the restoration module for KStudio One.
//!
//! One `restore` call does the whole job: plan tiles that fit the memory the
//! machine actually has, run the picture model tile by tile, stitch with a
//! feathered seam, find faces, align them to the 512 FFHQ frame, repair each
//! one with the chosen face engine, and paste them back.
//!
//! Everything that costs memory is a tile, never the whole picture, so a 4 GB
//! card holds a 24 megapixel file. The tile size is a setting, not a constant.
//!
//! Model choice is a ladder (`models::ladder`): the best model the machine can
//! run wins, the reason is recorded and shown, and the user can override it.
//!
//! Licensing: `CodeFormer` and `RestoreFormer++` are non-commercial. They live
//! behind the Cargo feature `noncommercial`. Building without that feature
//! removes them from the binary completely — see `docs/LICENSE-MATRIX.md`.

pub mod cloud;
pub mod download;
pub mod engine;
pub mod face;
pub mod keys;
pub mod models;
pub mod tiling;
pub mod verify;
pub mod vram;

pub use engine::{Engine, EpKind, RestoreOptions, RestoreOutcome};
pub use verify::verify_entry;
pub use models::{ModelKind, ModelSpec};
