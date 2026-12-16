import React, { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown } from "lucide-react";
import type { SupportedLanguage } from '../../../locales/types';

interface Option {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  error?: boolean;
  onFocus?: () => void;
  isLoadingOptions?: boolean;
  loadingMessage?: string;
  lang?: SupportedLanguage;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder,
  disabled = false,
  error = false,
  onFocus,
  isLoadingOptions = false,
  lang = 'vi',
  loadingMessage = lang === 'ja' ? '読み込み中…' : 'Loading...',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(() => {
    return options.find((opt) => opt.value === value);
  }, [options, value]);

  const removeDiacritics = (str: string) => {
    return str
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  };

  const normalizedOptions = useMemo(() => {
    return options.map((opt) => ({
      ...opt,
      searchKey: removeDiacritics(opt.label),
    }));
  }, [options]);

  const filteredOptions = useMemo(() => {
    if (!searchTerm.trim()) return options;
    const cleanSearch = removeDiacritics(searchTerm.trim());
    return normalizedOptions.filter((opt) =>
      opt.searchKey.includes(cleanSearch),
    );
  }, [options, normalizedOptions, searchTerm]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleFocus = () => {
    if (disabled) return;
    onFocus?.();
    setIsOpen(true);
    setSearchTerm("");
  };

  const handleSelect = (optValue: string) => {
    onChange(optValue);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <input
          type="text"
          aria-invalid={error}
          disabled={disabled}
          placeholder={placeholder}
          value={
            isOpen ? searchTerm : selectedOption ? selectedOption.label : ""
          }
          onChange={(e) => setSearchTerm(e.target.value)}
          onFocus={handleFocus}
          className={`w-full px-3 py-2 bg-white border rounded text-sm text-slate-900 placeholder:text-slate-400 min-h-[38px] focus:outline-none focus:ring-2 transition-[border-color,box-shadow] duration-150 cursor-pointer ${
            error
              ? "border-red-500 focus:ring-red-200"
              : "border-slate-200 focus:border-primary focus:ring-ring/30"
          }`}
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center text-slate-400 pointer-events-none">
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ease-out-quint ${isOpen ? "rotate-180" : ""}`}
          />
        </div>
      </div>

      {isOpen && !disabled && (
        <div className="absolute z-50 w-full mt-1 origin-top animate-popover-in overscroll-contain bg-white border border-slate-200 rounded-md shadow-xl max-h-60 overflow-y-auto py-1">
          {isLoadingOptions ? (
            <div className="px-4 py-3 text-xs text-slate-500 text-center">
              {loadingMessage}
            </div>
          ) : filteredOptions.length > 0 ? (
            filteredOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleSelect(opt.value)}
                className={`w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-accent hover:text-primary transition-colors ${
                  value === opt.value
                    ? "bg-accent text-primary font-semibold"
                    : ""
                }`}
              >
                {opt.label}
              </button>
            ))
          ) : (
            <div className="px-4 py-3 text-xs text-slate-500 text-center">
              {lang === 'ja'
                ? (searchTerm ? '該当する項目がありません' : '選択肢がありません')
                : lang === 'en'
                  ? (searchTerm ? 'No matching results' : 'No options')
                  : (searchTerm ? 'Không tìm thấy kết quả' : 'Không có dữ liệu')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
