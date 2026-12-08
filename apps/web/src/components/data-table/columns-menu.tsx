import type { RowData } from '@tanstack/react-table'
import { Columns3Icon, RotateCcwIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { DataTableInstance } from './data-table-features'

type ColumnsMenuProps<T extends RowData> = {
  table: DataTableInstance<T>
  onReset: () => void
}

/**
 * Show or hide the table's columns (data-tables FR-008). Only columns that can hide and have a label are
 * listed; items keep the menu open, so several columns can change in one visit.
 */
export function ColumnsMenu<T extends RowData>({ table, onReset }: ColumnsMenuProps<T>) {
  const { t } = useTranslation('common')
  const columns = table.getAllLeafColumns().filter((column) => column.getCanHide() && column.columnDef.meta?.label)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Columns3Icon aria-hidden="true" />
          {t('dataTable.columns')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>{t('dataTable.showColumns')}</DropdownMenuLabel>
        {columns.map((column) => (
          <DropdownMenuCheckboxItem
            key={column.id}
            checked={column.getIsVisible()}
            onCheckedChange={(checked) => column.toggleVisibility(checked === true)}
            onSelect={(event) => event.preventDefault()}
          >
            {column.columnDef.meta?.label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault()
            onReset()
          }}
        >
          <RotateCcwIcon aria-hidden="true" />
          {t('dataTable.resetColumns')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
