# Smart Image Renamer

A modern, elegant desktop application that uses Google's Gemini AI to intelligently rename images based on their content.

## Features

- Modern, dark-themed UI with drag-and-drop support
- Process individual images or entire folders
- Uses Gemini AI for intelligent image analysis
- Clean and intuitive interface
- Supports PNG, JPG, JPEG, GIF, and BMP files

## Setup

1. Install Python 3.8 or higher
2. Install the required dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Get a Google Gemini API key from https://makersuite.google.com/app/apikey
4. Create a `.env` file in the project directory and add your API key:
   ```
   GOOGLE_API_KEY=your_api_key_here
   ```

## Usage

1. Run the application:
   ```bash
   python main.py
   ```
2. Use the application in one of three ways:
   - Drag and drop images or folders onto the application window
   - Click "Select Files" to choose specific images
   - Click "Select Folder" to process an entire folder of images

The application will analyze each image using Gemini AI and rename it based on its content.

## Note

- The original file extension will be preserved
- Files are renamed in place
- A status indicator at the bottom shows the current operation
- Processing is done in the background, so the UI remains responsive 