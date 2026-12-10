//! Plants 3D engine: seeded plant growth and meshing, shared by native and WebAssembly builds.
pub mod bark;
pub mod colonize;
pub mod flower;
pub mod grow;
pub mod leaf;
pub mod mesh;
pub mod project;
pub mod worker;

#[cfg(target_arch = "wasm32")]
mod wasm {
    //! C ABI for WebAssembly hosts (src/engine-wasm.js): write a request with `alloc`, call
    //! `respond`, read `result_len` bytes from the returned pointer, then `dealloc` both buffers.
    use std::alloc::{alloc as allocate, dealloc as release, Layout};

    static mut RESULT_LEN: usize = 0;

    #[no_mangle]
    pub extern "C" fn alloc(len: usize) -> *mut u8 {
        unsafe { allocate(Layout::from_size_align(len.max(1), 1).unwrap()) }
    }

    #[no_mangle]
    pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
        unsafe { release(ptr, Layout::from_size_align(len.max(1), 1).unwrap()) }
    }

    #[no_mangle]
    pub extern "C" fn respond(ptr: *const u8, len: usize) -> *mut u8 {
        let input = unsafe { std::slice::from_raw_parts(ptr, len) };
        let output = crate::worker::respond(&String::from_utf8_lossy(input)).into_bytes();
        let out = alloc(output.len());
        unsafe {
            std::ptr::copy_nonoverlapping(output.as_ptr(), out, output.len());
            RESULT_LEN = output.len();
        }
        out
    }

    #[no_mangle]
    pub extern "C" fn result_len() -> usize {
        unsafe { RESULT_LEN }
    }
}
