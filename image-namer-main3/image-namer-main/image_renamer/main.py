import customtkinter as ctk
import google.generativeai as genai
from PIL import Image, ImageTk
import os
from pathlib import Path
from dotenv import load_dotenv
import threading
from tkinter import filedialog
import tkinter as tk
import io
import sys
import types

try:
    import tkinter.tix  # type: ignore[attr-defined]
except ImportError:
    tix_module = types.ModuleType("tkinter.tix")
    tix_module.Tk = tk.Tk
    sys.modules["tkinter.tix"] = tix_module

from tkinterdnd2 import DND_FILES, TkinterDnD
import json
from datetime import datetime
from collections import deque

# Load environment variables
load_dotenv()

# Configure Gemini API
GOOGLE_API_KEY = os.getenv('GOOGLE_API_KEY')
MODEL = None

if not GOOGLE_API_KEY:
    print("GOOGLE_API_KEY not found. Gemini features disabled.")
else:
    try:
        genai.configure(api_key=GOOGLE_API_KEY)
        print("Available models:")
        for m in genai.list_models():
            print(m.name)
        MODEL = genai.GenerativeModel('gemini-2.0-flash')
    except Exception as exc:
        print(f"Warning: Gemini setup failed ({exc}). Running without AI rename support.")

class CustomStdout:
    def __init__(self, text_widget):
        self.text_widget = text_widget
        self.stdout = sys.stdout

    def write(self, text):
        self.stdout.write(text)
        self.text_widget.insert("end", text)
        self.text_widget.see("end")

    def flush(self):
        self.stdout.flush()

class ImageRenamerApp(TkinterDnD.Tk):
    def __init__(self):
        super().__init__()

        # Configure window
        self.title("Smart Image Renamer")
        self.geometry("1400x800")
        
        # Configure grid
        self.grid_columnconfigure(1, weight=1)  # Main content area
        self.grid_rowconfigure(1, weight=1)     # Main content area

        # Set theme for CustomTkinter
        ctk.set_appearance_mode("dark")
        ctk.set_default_color_theme("blue")

        # Initialize undo/redo stacks
        self.undo_stack = deque(maxlen=50)  # Store up to 50 actions
        self.redo_stack = deque(maxlen=50)

        # Preview mode flag
        self.preview_mode = False
        self.preview_suggestions = {}
        self.gemini_ready = MODEL is not None

        # Load history
        self.history = self.load_history()

        # Create widgets
        self.create_widgets()
        
        if not self.gemini_ready:
            self.update_status("Gemini model unavailable. Set GOOGLE_API_KEY and restart for AI rename features.")

        # Configure drag and drop
        self.drop_frame.drop_target_register(DND_FILES)
        self.drop_frame.dnd_bind('<<Drop>>', self.handle_drop)

        # Redirect stdout to terminal display
        sys.stdout = CustomStdout(self.terminal_display)

        # Bind keyboard shortcuts
        self.bind('<Control-z>', lambda e: self.undo())
        self.bind('<Control-y>', lambda e: self.redo())

    def create_widgets(self):
        # Left Panel (History)
        history_frame = ctk.CTkFrame(self)
        history_frame.grid(row=0, column=0, rowspan=3, padx=10, pady=10, sticky="nsew")
        
        history_label = ctk.CTkLabel(
            history_frame,
            text="Rename History",
            font=ctk.CTkFont(size=16, weight="bold")
        )
        history_label.pack(pady=10, padx=10)

        self.history_display = ctk.CTkTextbox(
            history_frame,
            width=300,
            wrap="word"
        )
        self.history_display.pack(fill="both", expand=True, padx=10, pady=(0, 10))
        self.update_history_display()

        # Right Panel (Preview)
        preview_frame = ctk.CTkFrame(self)
        preview_frame.grid(row=0, column=2, rowspan=3, padx=10, pady=10, sticky="nsew")

        preview_label = ctk.CTkLabel(
            preview_frame,
            text="Image Preview",
            font=ctk.CTkFont(size=16, weight="bold")
        )
        preview_label.pack(pady=10, padx=10)

        self.preview_image = ctk.CTkLabel(
            preview_frame,
            text="No image selected",
            width=300,
            height=300
        )
        self.preview_image.pack(pady=10, padx=10)

        self.preview_info = ctk.CTkTextbox(
            preview_frame,
            width=300,
            height=100,
            wrap="word"
        )
        self.preview_info.pack(fill="x", padx=10, pady=10)

        # Main Content Area
        # Header
        header_frame = ctk.CTkFrame(self)
        header_frame.grid(row=0, column=1, padx=20, pady=(20,10), sticky="ew")
        
        title = ctk.CTkLabel(
            header_frame, 
            text="Smart Image Renamer", 
            font=ctk.CTkFont(size=24, weight="bold")
        )
        title.pack(side="left", padx=10)

        # Drop zone
        self.drop_frame = ctk.CTkFrame(self)
        self.drop_frame.grid(row=1, column=1, padx=20, pady=(0,10), sticky="nsew")
        
        self.drop_label = ctk.CTkLabel(
            self.drop_frame,
            text="Drag and drop images or folders here\nor",
            font=ctk.CTkFont(size=16)
        )
        self.drop_label.pack(expand=True)

        # Buttons
        button_frame = ctk.CTkFrame(self)
        button_frame.grid(row=2, column=1, padx=20, pady=(0,10), sticky="ew")

        select_folder_btn = ctk.CTkButton(
            button_frame,
            text="Select Folder",
            command=self.select_folder
        )
        select_folder_btn.pack(side="left", padx=10)

        select_files_btn = ctk.CTkButton(
            button_frame,
            text="Select Files",
            command=self.select_files
        )
        select_files_btn.pack(side="left", padx=10)

        preview_mode_btn = ctk.CTkButton(
            button_frame,
            text="Toggle Preview Mode",
            command=self.toggle_preview_mode
        )
        preview_mode_btn.pack(side="left", padx=10)

        self.apply_changes_btn = ctk.CTkButton(
            button_frame,
            text="Apply Changes",
            command=self.apply_preview_changes,
            state="disabled"  # Initially disabled
        )
        self.apply_changes_btn.pack(side="left", padx=10)

        undo_btn = ctk.CTkButton(
            button_frame,
            text="undo",
            command=self.undo
        )
        undo_btn.pack(side="left", padx=10)

        redo_btn = ctk.CTkButton(
            button_frame,
            text="Redo",
            command=self.redo
        )
        redo_btn.pack(side="left", padx=10)

        clear_history_btn = ctk.CTkButton(
            button_frame,
            text="Clear History",
            command=self.clear_history
        )
        clear_history_btn.pack(side="right", padx=10)

        # Terminal Display
        terminal_frame = ctk.CTkFrame(self)
        terminal_frame.grid(row=3, column=0, columnspan=3, padx=10, pady=(0,10), sticky="ew")
        
        terminal_label = ctk.CTkLabel(
            terminal_frame,
            text="Terminal Output",
            font=ctk.CTkFont(size=12)
        )
        terminal_label.pack(pady=(5,0))

        self.terminal_display = ctk.CTkTextbox(
            terminal_frame,
            height=150,
            font=ctk.CTkFont(family="Courier", size=12)
        )
        self.terminal_display.pack(fill="both", expand=True, padx=10, pady=5)

        # Status
        self.status_label = ctk.CTkLabel(
            self,
            text="Ready",
            font=ctk.CTkFont(size=12)
        )
        self.status_label.grid(row=4, column=0, columnspan=3, padx=20, pady=(0,10), sticky="w")

    def load_history(self):
        try:
            with open('rename_history.json', 'r') as f:
                return json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            return []

    def save_history(self):
        with open('rename_history.json', 'w') as f:
            json.dump(self.history, f, indent=2)

    def update_history_display(self):
        self.history_display.delete("1.0", "end")
        for entry in reversed(self.history):
            self.history_display.insert("end", f"Date: {entry['date']}\n")
            self.history_display.insert("end", f"Original: {entry['original']}\n")
            self.history_display.insert("end", f"New: {entry['new']}\n")
            self.history_display.insert("end", "-" * 40 + "\n")

    def clear_history(self):
        self.history = []
        self.save_history()
        self.update_history_display()

    def add_to_history(self, original_name, new_name):
        entry = {
            "date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "original": original_name,
            "new": new_name
        }
        self.history.append(entry)
        self.save_history()
        self.update_history_display()

    def update_status(self, text):
        """Update status label safely from any thread"""
        self.after(0, lambda: self.status_label.configure(text=text))

    def handle_drop(self, event):
        files = self.tk.splitlist(event.data)
        self.process_paths(files)

    def select_folder(self):
        folder = filedialog.askdirectory()
        if folder:
            self.process_paths([folder])

    def select_files(self):
        files = filedialog.askopenfilenames(
            filetypes=[("Image files", "*.png *.jpg *.jpeg *.gif *.bmp")]
        )
        if files:
            self.process_paths(files)

    def process_paths(self, paths):
        def process():
            print(f"Processing paths: {paths}")  # Debug print
            self.update_status("Processing...")
            for path in paths:
                print(f"Processing path: {path}")  # Debug print
                path = Path(path)
                if path.is_dir():
                    print(f"Processing directory: {path}")  # Debug print
                    self.process_directory(path)
                elif path.is_file() and path.suffix.lower() in ['.png', '.jpg', '.jpeg', '.gif', '.bmp']:
                    print(f"Processing image file: {path}")  # Debug print
                    self.process_image(path)
                else:
                    print(f"Skipping unsupported file: {path}")  # Debug print
            self.update_status("Ready")

        # Start the processing thread and store a reference to it
        self.processing_thread = threading.Thread(target=process, daemon=True)
        self.processing_thread.start()

    def process_directory(self, directory):
        for path in directory.rglob("*"):
            if path.is_file() and path.suffix.lower() in ['.png', '.jpg', '.jpeg', '.gif', '.bmp']:
                self.process_image(path)

    def process_image(self, image_path):
        try:
            print(f"Starting to process image: {image_path}")

            if not self.gemini_ready or MODEL is None:
                warning = ("Gemini model unavailable. Configure GOOGLE_API_KEY and restart to enable AI suggestions.")
                print(warning)
                self.update_status(warning)
                return

            # Update preview
            self.update_preview(image_path)
            
            # Open and prepare image for Gemini
            img = Image.open(image_path)
            print("Image opened successfully")
            
            # Get description from Gemini
            print("Requesting description from Gemini...")
            response = MODEL.generate_content(
                ["What would be a good, concise filename for this image? Respond with ONLY the filename, no extension.", img]
            )
            new_name = response.text.strip()
            print(f"Received new name suggestion: {new_name}")
            
            # Clean filename and add extension
            new_name = "".join(c for c in new_name if c.isalnum() or c in (' ', '-', '_')).strip()
            new_name = new_name.replace(' ', '_')
            new_path = image_path.parent / f"{new_name}{image_path.suffix}"
            print(f"Attempting to rename to: {new_path}")
            
            if self.preview_mode:
                # Store suggestion for preview
                self.preview_suggestions[image_path] = new_name
                self.update_preview(image_path)  # Refresh preview with suggestion
                self.update_status(f"Preview: {image_path.name} â†’ {new_path.name}")
                return
            
            # Rename file
            image_path.rename(new_path)
            status_text = f"Renamed: {image_path.name} â†’ {new_path.name}"
            print(status_text)
            self.update_status(status_text)
            
            # Add to history and undo stack
            entry = {
                "date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "original": str(image_path),
                "new": str(new_path)
            }
            self.history.append(entry)
            self.undo_stack.append(entry)
            self.redo_stack.clear()  # Clear redo stack on new action
            self.save_history()
            self.update_history_display()
            
        except Exception as e:
            error_text = f"Error processing {image_path.name}: {str(e)}"
            print(f"Error: {error_text}")
            self.update_status(error_text)

    def update_preview(self, image_path):
        try:
            # Open and resize image for preview
            img = Image.open(image_path)
            # Calculate aspect ratio
            aspect_ratio = img.width / img.height
            preview_width = 300
            preview_height = int(preview_width / aspect_ratio)
            
            # Resize image maintaining aspect ratio
            img = img.resize((preview_width, preview_height), Image.Resampling.LANCZOS)
            photo = ImageTk.PhotoImage(img)
            
            # Update preview image
            self.preview_image.configure(image=photo)
            self.preview_image.image = photo  # Keep a reference
            
            # Update preview info
            self.preview_info.delete("1.0", "end")
            self.preview_info.insert("end", f"File: {image_path.name}\n")
            self.preview_info.insert("end", f"Size: {img.width}x{img.height}\n")
            if image_path in self.preview_suggestions:
                self.preview_info.insert("end", f"Suggested name: {self.preview_suggestions[image_path]}\n")
            
        except Exception as e:
            print(f"Error updating preview: {e}")
            self.preview_image.configure(image=None, text="Error loading preview")

    def toggle_preview_mode(self):
        self.preview_mode = not self.preview_mode
        status = "Preview Mode: ON" if self.preview_mode else "Preview Mode: OFF"
        
        # Enable/disable Apply Changes button based on preview mode
        if self.preview_mode:
            self.apply_changes_btn.configure(state="normal")
        else:
            self.apply_changes_btn.configure(state="disabled")
            self.preview_suggestions.clear()  # Clear suggestions when leaving preview mode
            
        self.update_status(status)

    def apply_preview_changes(self):
        if not self.preview_suggestions:
            self.update_status("No changes to apply")
            return

        try:
            # Apply all pending renames
            for image_path, new_name in self.preview_suggestions.items():
                if not isinstance(image_path, Path):
                    image_path = Path(image_path)
                
                new_path = image_path.parent / f"{new_name}{image_path.suffix}"
                
                # Perform the rename
                image_path.rename(new_path)
                
                # Add to history and undo stack
                entry = {
                    "date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    "original": str(image_path),
                    "new": str(new_path)
                }
                self.history.append(entry)
                self.undo_stack.append(entry)
            
            # Clear redo stack since we're making new changes
            self.redo_stack.clear()
            
            # Update UI
            self.save_history()
            self.update_history_display()
            
            # Clear preview suggestions
            num_changes = len(self.preview_suggestions)
            self.preview_suggestions.clear()
            
            # Update status
            self.update_status(f"Applied {num_changes} rename{'s' if num_changes > 1 else ''}")
            
        except Exception as e:
            self.update_status(f"Error applying changes: {str(e)}")

    def undo(self):
        if not self.undo_stack:
            self.update_status("Nothing to undo")
            return
            
        action = self.undo_stack.pop()
        try:
            # Reverse the rename
            current_path = Path(action['new'])
            original_path = Path(action['original'])
            current_path.rename(original_path)
            
            # Add to redo stack
            self.redo_stack.append(action)
            
            # Update status
            self.update_status(f"Undid rename: {current_path.name} â†’ {original_path.name}")
            
            # Remove from history
            self.history.remove(action)
            self.save_history()
            self.update_history_display()
            
        except Exception as e:
            self.update_status(f"Error during undo: {str(e)}")

    def redo(self):
        if not self.redo_stack:
            self.update_status("Nothing to redo")
            return
            
        action = self.redo_stack.pop()
        try:
            # Redo the rename
            current_path = Path(action['original'])
            new_path = Path(action['new'])
            current_path.rename(new_path)
            
            # Add back to undo stack
            self.undo_stack.append(action)
            
            # Update status
            self.update_status(f"Redid rename: {current_path.name} â†’ {new_path.name}")
            
            # Add back to history
            self.history.append(action)
            self.save_history()
            self.update_history_display()
            
        except Exception as e:
            self.update_status(f"Error during redo: {str(e)}")

if __name__ == "__main__":
    app = ImageRenamerApp()
    app.mainloop() 



